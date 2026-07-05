/**
 * 解析并补全平仓原因（position_close_events 与 trades 关联）
 */
import type { Client } from "@libsql/client";

type DbRow = Record<string, unknown>;

function parseTimestampMs(value: unknown): number | null {
  if (value == null || value === "") return null;
  const ms = new Date(String(value)).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * 多策略查找平仓原因
 */
export async function lookupCloseReason(
  dbClient: Client,
  params: {
    orderId: string;
    symbol: string;
    side: string;
    closeTimestamp: string;
  }
): Promise<string | null> {
  const { orderId, symbol, side, closeTimestamp } = params;

  if (orderId) {
    const byOrderId = await dbClient.execute({
      sql: `SELECT close_reason FROM position_close_events
            WHERE order_id = ? OR close_trade_id = ?
            ORDER BY created_at DESC LIMIT 1`,
      args: [orderId, orderId],
    });
    if (byOrderId.rows[0]?.close_reason) {
      return String(byOrderId.rows[0].close_reason);
    }
  }

  const closeMs = parseTimestampMs(closeTimestamp);
  if (closeMs != null) {
    const byTime = await dbClient.execute({
      sql: `SELECT close_reason FROM position_close_events
            WHERE symbol = ? AND side = ?
            ORDER BY ABS(strftime('%s', created_at) - strftime('%s', ?)) ASC
            LIMIT 1`,
      args: [symbol, side, closeTimestamp],
    });
    const reason = byTime.rows[0]?.close_reason;
    if (reason) {
      const eventMs = parseTimestampMs(byTime.rows[0]?.created_at);
      if (eventMs != null && Math.abs(eventMs - closeMs) <= 10 * 60 * 1000) {
        return String(reason);
      }
    }
  }

  return null;
}

/**
 * 根据条件单状态推断平仓原因（用于缺失 position_close_events 的历史数据）
 */
export async function inferCloseReason(
  dbClient: Client,
  params: {
    symbol: string;
    side: string;
    closePrice: number;
    closeTimestamp: string;
  }
): Promise<string> {
  const { symbol, side, closePrice, closeTimestamp } = params;
  const closeMs = parseTimestampMs(closeTimestamp);
  if (closeMs == null || closePrice <= 0) {
    return "manual_close";
  }

  const orders = await dbClient.execute({
    sql: `SELECT type, trigger_price, status, updated_at
          FROM price_orders
          WHERE symbol = ? AND side = ?
          ORDER BY updated_at DESC`,
    args: [symbol, side],
  });

  for (const row of orders.rows) {
    const triggerPrice = Number(row.trigger_price ?? 0);
    if (triggerPrice <= 0) continue;

    const priceDiff = Math.abs(closePrice - triggerPrice) / triggerPrice;
    if (priceDiff > 0.005) continue;

    const orderType = String(row.type);
    if (orderType === "stop_loss") return "stop_loss_triggered";
    if (orderType === "take_profit") return "take_profit_triggered";
  }

  // 平仓后条件单被取消，通常是 AI/手动全平
  for (const row of orders.rows) {
    if (String(row.status) !== "cancelled") continue;
    const updatedMs = parseTimestampMs(row.updated_at);
    if (updatedMs != null && Math.abs(updatedMs - closeMs) <= 2 * 60 * 1000) {
      return "manual_close";
    }
  }

  return "manual_close";
}

/**
 * 为缺失 position_close_events 的平仓记录补写事件
 */
export async function backfillCloseEvent(
  dbClient: Client,
  params: {
    closeRow: DbRow;
    openRow: DbRow;
    closeReason: string;
    pnl: number;
    totalFee: number;
  }
): Promise<void> {
  const { closeRow, openRow, closeReason, pnl, totalFee } = params;

  const existing = await dbClient.execute({
    sql: `SELECT id FROM position_close_events
          WHERE order_id = ? OR close_trade_id = ?
          LIMIT 1`,
    args: [closeRow.order_id, closeRow.order_id],
  });
  if (existing.rows.length > 0) return;

  const openPrice = Number(openRow.price ?? 0);
  const closePrice = Number(closeRow.price ?? 0);
  const quantity = Number(closeRow.quantity ?? 0);
  const leverage = Number(openRow.leverage ?? closeRow.leverage ?? 1) || 1;
  const openValue = openPrice * quantity;
  const margin = leverage > 0 ? openValue / leverage : openValue;
  const pnlPercent = margin > 0 ? (pnl / margin) * 100 : 0;

  const triggerType =
    closeReason.includes("stop_loss") ||
    closeReason.includes("take_profit") ||
    closeReason === "trailing_stop"
      ? "exchange_order"
      : closeReason === "forced_close"
        ? "system_risk"
        : "ai_decision";

  await dbClient.execute({
    sql: `INSERT INTO position_close_events
          (symbol, side, close_reason, trigger_type, close_price, entry_price,
           quantity, leverage, pnl, pnl_percent, fee, order_id, close_trade_id,
           position_order_id, created_at, processed)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      closeRow.symbol,
      closeRow.side,
      closeReason,
      triggerType,
      closePrice,
      openPrice,
      quantity,
      leverage,
      pnl,
      pnlPercent,
      totalFee,
      closeRow.order_id,
      closeRow.order_id,
      openRow.order_id ?? null,
      closeRow.timestamp ?? new Date().toISOString(),
      1,
    ],
  });
}
