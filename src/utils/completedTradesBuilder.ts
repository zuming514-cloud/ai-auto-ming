/**
 * 构建完整交易记录（开平仓配对 + 盈亏重算 + 平仓原因）
 */
import type { Client } from "@libsql/client";
import { getExchangeClient } from "../exchanges";
import { createLogger } from "./logger";
import { backfillCloseEvent, inferCloseReason, lookupCloseReason } from "./closeReasonResolver";

const logger = createLogger({
  name: "completed-trades-builder",
  level: "info",
});

export interface CompletedTrade {
  id: unknown;
  symbol: unknown;
  side: unknown;
  leverage: number;
  openPrice: number;
  closePrice: number;
  quantity: number;
  openTime: unknown;
  closeTime: unknown;
  holdingTime: string;
  holdingTimeMs: number;
  totalFee: number;
  pnl: number;
  closeReason: string | null;
}

export interface TradeStats {
  totalTrades: number;
  winTrades: number;
  lossTrades: number;
  winRate: number;
  totalPnl: number;
  totalProfit: number;
  totalLoss: number;
  profitFactor: number | null;
  maxWin: number;
  maxLoss: number;
}

function parseNumber(value: unknown, fallback = 0): number {
  if (value == null || value === "") return fallback;
  const num = typeof value === "string" ? Number.parseFloat(value) : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function parseInteger(value: unknown, fallback = 1): number {
  if (value == null || value === "") return fallback;
  const num = typeof value === "string" ? Number.parseInt(value, 10) : Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export async function buildCompletedTrades(
  dbClient: Client,
  limit = 50,
  options: { backfillCloseEvents?: boolean } = {}
): Promise<CompletedTrade[]> {
  const { backfillCloseEvents = true } = options;

  const result = await dbClient.execute({
    sql: `SELECT t.*, pce.close_reason
          FROM trades t
          LEFT JOIN position_close_events pce ON t.order_id = pce.order_id
          WHERE t.type = 'close'
          ORDER BY strftime('%s', t.timestamp) DESC
          LIMIT ?`,
    args: [limit],
  });

  if (!result.rows || result.rows.length === 0) {
    return [];
  }

  const completedTrades: CompletedTrade[] = [];

  for (const closeRow of result.rows) {
    const openResult = await dbClient.execute({
      sql: `SELECT * FROM trades
            WHERE symbol = ?
            AND side = ?
            AND type = 'open'
            AND timestamp < ?
            ORDER BY timestamp DESC
            LIMIT 1`,
      args: [closeRow.symbol, closeRow.side, closeRow.timestamp],
    });

    if (!openResult.rows || openResult.rows.length === 0) {
      continue;
    }

    const openRow = openResult.rows[0];
    const openTime = new Date(openRow.timestamp as string);
    const closeTime = new Date(closeRow.timestamp as string);

    if (Number.isNaN(openTime.getTime()) || Number.isNaN(closeTime.getTime())) {
      logger.warn(`无效的时间戳: open=${openRow.timestamp}, close=${closeRow.timestamp}`);
      continue;
    }

    const holdingTimeMs = closeTime.getTime() - openTime.getTime();
    if (holdingTimeMs < 0) {
      logger.warn(`持仓时间为负值: symbol=${closeRow.symbol}`);
      continue;
    }

    const hours = Math.floor(holdingTimeMs / (1000 * 60 * 60));
    const minutes = Math.floor((holdingTimeMs % (1000 * 60 * 60)) / (1000 * 60));
    const holdingTime = hours > 0 ? `${hours}时${minutes}分` : `${minutes}分`;

    const openFee = parseNumber(openRow.fee);
    const closeFee = parseNumber(closeRow.fee);
    const totalFee = openFee + closeFee;

    const leverage = parseInteger(openRow.leverage, parseInteger(closeRow.leverage, 1));
    const openPrice = parseNumber(openRow.price);
    const closePrice = parseNumber(closeRow.price);
    const quantity = parseNumber(closeRow.quantity);

    let pnl = closeRow.pnl != null && closeRow.pnl !== ""
      ? parseNumber(closeRow.pnl, Number.NaN)
      : Number.NaN;

    const priceMoved = openPrice > 0 && Math.abs(closePrice - openPrice) / openPrice > 0.00001;
    if ((!Number.isFinite(pnl) || (pnl === 0 && priceMoved)) && quantity > 0) {
      try {
        const exchangeClient = getExchangeClient();
        const contract = exchangeClient.normalizeContract(closeRow.symbol as string);
        const grossPnl = await exchangeClient.calculatePnl(
          openPrice,
          closePrice,
          quantity,
          closeRow.side as "long" | "short",
          contract
        );
        pnl = grossPnl - totalFee;
      } catch (recalcError) {
        logger.warn(`重新计算 ${closeRow.symbol} 平仓盈亏失败`, recalcError as any);
        if (!Number.isFinite(pnl)) {
          pnl = 0;
        }
      }
    } else if (!Number.isFinite(pnl)) {
      pnl = 0;
    }

    let closeReason = closeRow.close_reason ? String(closeRow.close_reason) : null;

    if (!closeReason) {
      closeReason = await lookupCloseReason(dbClient, {
        orderId: String(closeRow.order_id ?? ""),
        symbol: String(closeRow.symbol),
        side: String(closeRow.side),
        closeTimestamp: String(closeRow.timestamp),
      });
    }

    if (!closeReason) {
      closeReason = await inferCloseReason(dbClient, {
        symbol: String(closeRow.symbol),
        side: String(closeRow.side),
        closePrice,
        closeTimestamp: String(closeRow.timestamp),
      });

      if (backfillCloseEvents) {
        try {
          await backfillCloseEvent(dbClient, {
            closeRow,
            openRow,
            closeReason,
            pnl,
            totalFee,
          });
        } catch (backfillError) {
          logger.warn(`补写 ${closeRow.symbol} 平仓事件失败`, backfillError as any);
        }
      }
    }

    completedTrades.push({
      id: closeRow.id,
      symbol: closeRow.symbol,
      side: closeRow.side,
      leverage,
      openPrice,
      closePrice,
      quantity,
      openTime: openRow.timestamp,
      closeTime: closeRow.timestamp,
      holdingTime,
      holdingTimeMs,
      totalFee,
      pnl,
      closeReason,
    });
  }

  return completedTrades;
}

export function computeTradeStats(trades: CompletedTrade[]): TradeStats {
  const totalTrades = trades.length;
  const winTrades = trades.filter((trade) => trade.pnl > 0).length;
  const lossTrades = trades.filter((trade) => trade.pnl < 0).length;
  const winRate = totalTrades > 0 ? (winTrades / totalTrades) * 100 : 0;
  const totalPnl = trades.reduce((sum, trade) => sum + trade.pnl, 0);

  const winningPnls = trades.filter((trade) => trade.pnl > 0).map((trade) => trade.pnl);
  const losingPnls = trades.filter((trade) => trade.pnl < 0).map((trade) => trade.pnl);

  const maxWin = winningPnls.length > 0 ? Math.max(...winningPnls) : 0;
  const maxLoss = losingPnls.length > 0 ? Math.min(...losingPnls) : 0;

  const totalProfit = winningPnls.reduce((sum, pnl) => sum + pnl, 0);
  const totalLoss = losingPnls.reduce((sum, pnl) => sum + Math.abs(pnl), 0);
  const profitFactor = totalLoss > 0 ? totalProfit / totalLoss : null;

  return {
    totalTrades,
    winTrades,
    lossTrades,
    winRate,
    totalPnl,
    totalProfit,
    totalLoss,
    profitFactor,
    maxWin,
    maxLoss,
  };
}
