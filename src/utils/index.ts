/**
 * ai-auto-trading - AI 加密货币自动交易系统
 * Copyright (C) 2025 losesky
 * 
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 * 
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 * 
 * You should have received a copy of the GNU Affero General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */

/**
 * 工具函数导出
 */
export * from './timeUtils';

/**
 * 解析持仓或订单的 size 字段
 * 支持整数和小数，兼容 Gate.io（张数）和 Binance（币数量）
 * @param sizeValue - size 字段的值（可能是字符串或数字）
 * @returns 解析后的数值
 */
export function parsePositionSize(sizeValue: string | number | undefined | null): number {
  if (sizeValue === undefined || sizeValue === null || sizeValue === '') {
    return 0;
  }
  
  const parsed = Number.parseFloat(sizeValue.toString());
  return isNaN(parsed) ? 0 : parsed;
}

/**
 * 检查持仓或订单是否有效（size 不为 0）
 * @param sizeValue - size 字段的值
 * @returns 是否有效
 */
export function isValidPosition(sizeValue: string | number | undefined | null): boolean {
  return parsePositionSize(sizeValue) !== 0;
}

/**
 * 解析 Gate.io 持仓杠杆（与 App 显示一致）
 * - 逐仓：leverage 字段
 * - 全仓：leverage=0，实际倍数在 cross_leverage_limit（如 75x）
 * - 新版 API：lever 字段
 */
export function resolveGatePositionLeverage(position: Record<string, unknown>): number {
  const isolated = Number.parseFloat(String(position.leverage ?? position.Leverage ?? "0"));
  if (isolated > 0) {
    return Math.round(isolated);
  }

  const crossLimit = Number.parseFloat(String(
    position.crossLeverageLimit
    ?? position.cross_leverage_limit
    ?? "0"
  ));
  if (crossLimit > 0) {
    return Math.round(crossLimit);
  }

  const lever = Number.parseFloat(String(position.lever ?? "0"));
  if (lever > 0) {
    return Math.round(lever);
  }

  // 兜底：按名义价值/保证金推算实际占用倍数
  const margin = Number.parseFloat(String(position.margin ?? "0"));
  const positionValue = Number.parseFloat(String(position.value ?? "0"));
  if (margin > 0 && positionValue > 0) {
    return Math.max(1, Math.round(positionValue / margin));
  }

  return 0;
}

/**
 * 解析持仓保证金（开仓价值），用于计算收益率
 * Gate 全仓模式下 margin 可能为 0，需用 initialMargin 或 名义价值/杠杆 推算
 */
export function resolvePositionOpenValue(params: {
  margin: number;
  initialMargin?: number;
  positionValue?: number;
  coinQuantity: number;
  entryPrice: number;
  leverage: number;
}): number {
  const { margin, initialMargin, positionValue, coinQuantity, entryPrice, leverage } = params;

  if (margin > 0) {
    return margin;
  }
  if (initialMargin && initialMargin > 0) {
    return initialMargin;
  }

  const notional = positionValue && positionValue > 0
    ? positionValue
    : coinQuantity * entryPrice;

  if (notional > 0 && leverage > 0) {
    return notional / leverage;
  }

  return 0;
}
