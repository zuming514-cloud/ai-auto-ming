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

// AI Trading Monitor - 使用真实 API
class TradingMonitor {
    constructor() {
        this.cryptoPrices = new Map();
        this.accountData = null;
        this.equityChart = null;
        this.chartTimeframe = '24'; // 固定24小时
        this.lastLogId = 0;
        this.logsPaused = false;
        this.tickerMarqueeId = null;
        this.tickerResizeHandler = null;
        this.init();
    }

    async init() {
        await this.loadInitialData();
        this.initEquityChart();
        this.startDataUpdates();
        this.initTabs();
        this.initChat();
        this.initDecisionNavigation();
        this.initTerminalLogs();
        this.initTickerResizeHandler();
        this.updateLastUpdateTime();
    }

    escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // 基于交易所 mark 价盈亏，叠加 ticker 与 mark 的价差（使用实际币数量，非合约张数）
    calcUnrealizedPnl(pos, currentPrice) {
        const coinQuantity = pos.coinQuantity ?? pos.quantity;
        const markPrice = pos.currentPrice;
        const sideSign = pos.side === 'long' ? 1 : -1;

        if (this.cryptoPrices.has(pos.symbol) && markPrice > 0) {
            return pos.unrealizedPnl + (currentPrice - markPrice) * coinQuantity * sideSign;
        }

        return pos.unrealizedPnl;
    }

    initTerminalLogs() {
        const pauseBtn = document.getElementById('logs-pause-btn');
        if (pauseBtn) {
            pauseBtn.addEventListener('click', () => {
                this.logsPaused = !this.logsPaused;
                pauseBtn.textContent = this.logsPaused ? '继续' : '暂停';
                pauseBtn.classList.toggle('paused', this.logsPaused);
            });
        }

        this.loadTerminalLogs(true);
    }

    formatLogTime(timestamp) {
        const match = String(timestamp).match(/(\d{2}:\d{2}:\d{2})$/);
        return match ? match[1] : timestamp;
    }

    formatLogLevel(level) {
        const map = {
            info: 'INFO',
            warn: 'WARN',
            error: 'ERR',
            debug: 'DBG',
            trace: 'TRC',
            fatal: 'FTL',
        };
        return map[level] || String(level).toUpperCase().slice(0, 3);
    }

    shortenModuleName(name) {
        const text = String(name || '');
        return text.length > 18 ? `${text.slice(0, 16)}…` : text;
    }

    setText(id, value) {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    }

    setSignedClass(id, isPositive) {
        const el = document.getElementById(id);
        if (el) {
            el.classList.toggle('positive', isPositive);
            el.classList.toggle('negative', !isPositive);
        }
    }

    async loadTerminalLogs(initial = false) {
        if (this.logsPaused && !initial) return;

        const output = document.getElementById('terminal-output');
        if (!output) return;

        try {
            const params = new URLSearchParams({ limit: '300' });
            if (!initial && this.lastLogId > 0) {
                params.set('after', String(this.lastLogId));
            }

            const response = await fetch(`/api/terminal-logs?${params}`);
            const data = await response.json();

            if (data.error) {
                console.error('加载终端日志失败:', data.error);
                return;
            }

            const logs = data.logs || [];

            if (initial) {
                output.innerHTML = '';
                this.lastLogId = 0;
            }

            if (logs.length === 0 && initial) {
                output.innerHTML = '<div class="terminal-line terminal-line-dim">暂无日志，系统启动后将自动显示...</div>';
                return;
            }

            const shouldAutoScroll = document.getElementById('logs-auto-scroll')?.checked !== false;
            const wasAtBottom = output
                ? output.scrollHeight - output.scrollTop - output.clientHeight < 40
                : true;

            logs.forEach((log) => {
                const line = document.createElement('div');
                line.className = 'terminal-line';
                line.dataset.logId = log.id;
                line.innerHTML = `
                    <div class="terminal-meta">
                        <span class="terminal-time">${this.escapeHtml(this.formatLogTime(log.timestamp))}</span>
                        <span class="terminal-level ${this.escapeHtml(log.level)}">${this.escapeHtml(this.formatLogLevel(log.level))}</span>
                        <span class="terminal-name">${this.escapeHtml(this.shortenModuleName(log.name))}</span>
                    </div>
                    <div class="terminal-message">${this.escapeHtml(log.message)}</div>
                `;
                output.appendChild(line);
                this.lastLogId = Math.max(this.lastLogId, log.id);
            });

            // 限制 DOM 节点数量，避免页面卡顿
            while (output.children.length > 500) {
                output.removeChild(output.firstChild);
            }

            if (shouldAutoScroll && (initial || wasAtBottom)) {
                output.scrollTop = output.scrollHeight;
            }
        } catch (error) {
            console.error('加载终端日志失败:', error);
        }
    }

    updateLastUpdateTime() {
        const el = document.getElementById('last-update');
        if (!el) return;
        const now = new Date();
        el.textContent = `更新于 ${now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
    }

    // 加载初始数据
    async loadInitialData() {
        try {
            await Promise.all([
                this.loadAccountData(),
                this.loadPositionsData(),
                this.loadTradesData(),
                this.loadLogsData(),
                this.loadTickerPrices(),
                this.loadTradingStats()
            ]);
            this.updateLastUpdateTime();
        } catch (error) {
            console.error('加载初始数据失败:', error);
        }
    }

    // 加载账户数据
    async loadAccountData() {
        try {
            const response = await fetch('/api/account');
            const data = await response.json();
            
            if (data.error) {
                console.error('API错误:', data.error);
                return;
            }

            this.accountData = data;
            
            // 使用和 app.js 相同的算法计算总资产
            // API 返回的 totalBalance 不包含未实现盈亏
            // 显示的总资产需要加上未实现盈亏，以便实时反映持仓盈亏
            const totalBalanceWithPnl = data.totalBalance + data.unrealisedPnl;
            
            // 更新总资产
            const accountValueEl = document.getElementById('account-value');
            if (accountValueEl) {
                accountValueEl.textContent = formatUSDT(totalBalanceWithPnl);
            }
            this.setText('hero-account-value', `$${formatUSDT(totalBalanceWithPnl)}`);

            // 计算总盈亏和盈亏比例
            const totalPnl = totalBalanceWithPnl - data.initialBalance;
            const pnlPercent = (totalPnl / data.initialBalance) * 100;
            const isProfit = totalPnl >= 0;
            const totalPnlText = `${isProfit ? '+' : ''}$${formatUSDT(totalPnl)} (${isProfit ? '+' : ''}${formatPercent(pnlPercent)}%)`;
            this.setText('hero-total-pnl', totalPnlText);
            this.setSignedClass('hero-total-pnl', isProfit);
            
            // 更新总盈亏
            const balancePnlEl = document.getElementById('balance-pnl');
            if (balancePnlEl) {
                balancePnlEl.textContent = `${isProfit ? '+' : ''}${formatUSDT(totalPnl)}`;
                balancePnlEl.className = 'balance-pnl ' + (isProfit ? 'positive' : 'negative');
            }
            
            // 更新盈亏比例
            const balancePercentEl = document.getElementById('balance-percent');
            if (balancePercentEl) {
                balancePercentEl.textContent = `(${isProfit ? '+' : ''}${formatPercent(pnlPercent)}%)`;
                balancePercentEl.className = 'balance-percent ' + (isProfit ? 'positive' : 'negative');
            }

            // 更新可用余额
            const availableBalanceEl = document.getElementById('available-balance');
            if (availableBalanceEl) {
                availableBalanceEl.textContent = `${formatUSDT(data.availableBalance)} USDT`;
            }

            // 更新未实现盈亏（带符号和颜色）
            const unrealisedPnlEl = document.getElementById('unrealised-pnl');
            if (unrealisedPnlEl) {
                const pnlValue = (data.unrealisedPnl >= 0 ? '+' : '') + formatUSDT(data.unrealisedPnl);
                unrealisedPnlEl.textContent = `${pnlValue} USDT`;
                unrealisedPnlEl.className = 'metric-value ' + (data.unrealisedPnl >= 0 ? 'positive' : 'negative');
            }
            const coreUnrealisedPnlEl = document.getElementById('core-unrealised-pnl');
            if (coreUnrealisedPnlEl) {
                const pnlValue = `${data.unrealisedPnl >= 0 ? '+' : ''}${formatUSDT(data.unrealisedPnl)} USDT`;
                coreUnrealisedPnlEl.textContent = pnlValue;
                coreUnrealisedPnlEl.classList.toggle('negative', data.unrealisedPnl >= 0);
                coreUnrealisedPnlEl.classList.toggle('positive', data.unrealisedPnl < 0);
            }

            // 计算保证金比率
            // 保证金比率 = (已用保证金 / 总资产) * 100
            // 已用保证金 = 总资产 - 可用余额
            const usedMargin = totalBalanceWithPnl - data.availableBalance;
            const marginRatio = totalBalanceWithPnl > 0 ? (usedMargin / totalBalanceWithPnl) * 100 : 0;
            
            const marginRatioEl = document.getElementById('margin-ratio');
            if (marginRatioEl) {
                marginRatioEl.textContent = `${formatPercent(marginRatio)}%`;
                // 根据保证金比率设置颜色
                if (marginRatio < 50) {
                    marginRatioEl.className = 'metric-value';
                } else if (marginRatio < 180) {
                    marginRatioEl.className = 'metric-value';
                } else {
                    marginRatioEl.className = 'metric-value negative';
                }
            }
            const coreMarginRatioEl = document.getElementById('core-margin-ratio');
            if (coreMarginRatioEl) {
                coreMarginRatioEl.textContent = `${formatPercent(marginRatio)}%`;
                coreMarginRatioEl.classList.toggle('negative', marginRatio >= 80);
                coreMarginRatioEl.classList.toggle('positive', marginRatio < 50);
            }

            // 更新风险状态
            this.updateRiskStatus(marginRatio);
            
        } catch (error) {
            console.error('加载账户数据失败:', error);
        }
    }

    // 加载持仓数据
    async loadPositionsData() {
        try {
            const response = await fetch('/api/positions');
            const data = await response.json();
            
            const positionsBody = document.getElementById('positions-body');
            const positionsCardsContainer = document.getElementById('positions-cards-container');
            
            // 更新 "当前持仓" 标签显示数量
            const positionsTabButton = document.querySelector('.tab-button[data-tab="positions"]');
            if (positionsTabButton) {
                const count = data.count || data.positions?.length || 0;
                positionsTabButton.textContent = `当前持仓(${count})`;
            }
            
            if (!data.positions || data.positions.length === 0) {
                // 更新表格
                if (positionsBody) {
                    positionsBody.innerHTML = '<tr><td colspan="8" class="empty-state">暂无持仓</td></tr>';
                }
                // 更新小卡片
                if (positionsCardsContainer) {
                    positionsCardsContainer.innerHTML = '<div class="positions-cards-empty">暂无持仓</div>';
                }
                return;
            }

            // 更新加密货币价格
            data.positions.forEach(pos => {
                this.cryptoPrices.set(pos.symbol, pos.currentPrice);
            });
            this.updateTickerPrices();

            // 更新持仓表格
            if (positionsBody) {
                positionsBody.innerHTML = data.positions.map(pos => {
                    // 🔧 使用实时价格（优先从cryptoPrices缓存获取，否则使用API返回的价格）
                    const currentPrice = this.cryptoPrices.get(pos.symbol) || pos.currentPrice;
                    const unrealizedPnl = this.calcUnrealizedPnl(pos, currentPrice);
                    
                    // 🔧 收益率 = 未实现盈亏 / 保证金（Gate 全仓 margin 可能为 0，用 openValue）
                    let margin = pos.openValue;
                    if (!margin || margin <= 0) {
                        const qty = pos.coinQuantity ?? pos.quantity;
                        margin = pos.leverage > 0 ? (qty * pos.entryPrice) / pos.leverage : 0;
                    }
                    const profitPercent = margin > 0
                        ? ((unrealizedPnl / margin) * 100)
                        : 0;
                    
                    // 方向显示 - 与交易历史统一样式
                    const sideText = pos.side === 'long' ? 'LONG' : 'SHORT';
                    const sideClass = pos.side === 'long' ? 'long' : 'short';
                    const leverage = pos.leverage > 0 ? pos.leverage : '-';
                    
                    // 盈亏显示
                    const pnlClass = unrealizedPnl >= 0 ? 'profit' : 'loss';
                    const pnlText = unrealizedPnl >= 0 ? `+$${formatUSDT(unrealizedPnl)}` : `-$${formatUSDT(Math.abs(unrealizedPnl))}`;
                    
                    return `
                        <tr>
                            <td><span class="symbol">${pos.symbol}</span></td>
                            <td><span class="side ${sideClass}">${sideText}</span></td>
                            <td>${leverage}x</td>
                            <td>$${formatPriceBySymbol(pos.symbol, pos.entryPrice)}</td>
                            <td>$${formatUSDT(pos.openValue)}</td>
                            <td>$${formatPriceBySymbol(pos.symbol, currentPrice)}</td>
                            <td><span class="${pnlClass}">${pnlText}</span></td>
                            <td class="${pnlClass}">
                                ${unrealizedPnl >= 0 ? '+' : ''}${formatPercent(profitPercent)}%
                            </td>
                        </tr>
                    `;
                }).join('');
            }

            // 更新持仓小卡片
            if (positionsCardsContainer) {
                positionsCardsContainer.innerHTML = data.positions.map(pos => {
                    // 🔧 使用实时价格（优先从cryptoPrices缓存获取，否则使用API返回的价格）
                    const currentPrice = this.cryptoPrices.get(pos.symbol) || pos.currentPrice;
                    const unrealizedPnl = this.calcUnrealizedPnl(pos, currentPrice);
                    
                    // 🔧 收益率 = 未实现盈亏 / 保证金（Gate 全仓 margin 可能为 0，用 openValue）
                    let margin = pos.openValue;
                    if (!margin || margin <= 0) {
                        const qty = pos.coinQuantity ?? pos.quantity;
                        margin = pos.leverage > 0 ? (qty * pos.entryPrice) / pos.leverage : 0;
                    }
                    const profitPercent = margin > 0
                        ? ((unrealizedPnl / margin) * 100)
                        : 0;
                    const sideClass = pos.side;
                    const sideText = pos.side === 'long' ? '多' : '空';
                    const pnlClass = unrealizedPnl >= 0 ? 'positive' : 'negative';
                    const leverage = pos.leverage > 0 ? pos.leverage : '-';
                    
                    return `
                        <div class="position-card ${sideClass} ${pnlClass}">
                            <span class="position-card-symbol">${pos.symbol} ${leverage}x</span>
                            <span class="position-card-pnl ${pnlClass}">
                                ${sideText} ${unrealizedPnl >= 0 ? '+' : ''}$${formatUSDT(unrealizedPnl)} (${unrealizedPnl >= 0 ? '+' : ''}${formatPercent(profitPercent)}%)
                            </span>
                        </div>
                    `;
                }).join('');
            }
            
        } catch (error) {
            console.error('加载持仓数据失败:', error);
        }
    }

    // 加载条件单数据（止盈止损）- 只显示活跃的条件单
    async loadPriceOrdersData() {
        try {
            const response = await fetch('/api/price-orders');
            const data = await response.json();
            
            if (data.error) {
                console.error('API错误:', data.error);
                return;
            }
            
            // 更新 "止盈止损" 标签显示活跃持仓数量（每个持仓有止损+止盈）
            const priceOrdersTabButton = document.querySelector('.tab-button[data-tab="price-orders"]');
            if (priceOrdersTabButton) {
                // 活跃订单数 / 2 = 活跃持仓数
                const activePositionCount = Math.floor((data.count || 0) / 2);
                priceOrdersTabButton.textContent = `止盈止损(${activePositionCount})`;
            }

            const priceOrdersBody = document.getElementById('price-orders-body');
            
            if (!data.priceOrders || data.priceOrders.length === 0) {
                if (priceOrdersBody) {
                    priceOrdersBody.innerHTML = '<tr><td colspan="8" class="empty-state">暂无活跃条件单</td></tr>';
                }
                return;
            }

            // 按币种、方向和开仓订单ID分组，合并止损和止盈
            const groupedOrders = {};
            
            data.priceOrders.forEach(order => {
                // 使用 position_order_id 作为分组键（如果没有则使用时间戳兼容旧数据）
                const key = order.position_order_id 
                    ? `${order.symbol}_${order.side}_${order.position_order_id}`
                    : `${order.symbol}_${order.side}_${Math.floor(new Date(order.created_at).getTime() / 1000)}`;
                
                if (!groupedOrders[key]) {
                    groupedOrders[key] = {
                        symbol: order.symbol,
                        side: order.side,
                        quantity: order.quantity,
                        created_at: order.created_at,
                        stopLoss: null,
                        takeProfit: null
                    };
                }
                
                if (order.type === 'stop_loss') {
                    groupedOrders[key].stopLoss = order.trigger_price;
                } else if (order.type === 'take_profit') {
                    groupedOrders[key].takeProfit = order.trigger_price;
                }
            });

            // 渲染条件单表格
            if (priceOrdersBody) {
                const rows = Object.values(groupedOrders)
                    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
                    .map(group => {
                        // 方向显示
                        const sideText = group.side === 'long' ? 'LONG' : 'SHORT';
                        const sideClass = group.side === 'long' ? 'long' : 'short';
                        
                        // 时间格式化
                        const createdTime = new Date(group.created_at).toLocaleString('zh-CN', {
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit'
                        });
                        
                        // 获取当前价格
                        const currentPrice = this.cryptoPrices.get(group.symbol);
                        const currentPriceText = currentPrice ? 
                            `$${formatPriceBySymbol(group.symbol, currentPrice)}` : '--';
                        
                        // 止损价格显示（带偏差百分比）
                        let stopLossText = '--';
                        if (group.stopLoss) {
                            if (currentPrice) {
                                const deviation = ((group.stopLoss - currentPrice) / currentPrice * 100);
                                const deviationText = deviation >= 0 ? `+${deviation.toFixed(2)}` : deviation.toFixed(2);
                                stopLossText = `$${formatPriceBySymbol(group.symbol, group.stopLoss)} <span class="deviation">(${deviationText}%)</span>`;
                            } else {
                                stopLossText = `$${formatPriceBySymbol(group.symbol, group.stopLoss)}`;
                            }
                        }
                        
                        // 止盈价格显示（带偏差百分比）
                        let takeProfitText = '--';
                        if (group.takeProfit) {
                            if (currentPrice) {
                                const deviation = ((group.takeProfit - currentPrice) / currentPrice * 100);
                                const deviationText = deviation >= 0 ? `+${deviation.toFixed(2)}` : deviation.toFixed(2);
                                takeProfitText = `$${formatPriceBySymbol(group.symbol, group.takeProfit)} <span class="deviation">(${deviationText}%)</span>`;
                            } else {
                                takeProfitText = `$${formatPriceBySymbol(group.symbol, group.takeProfit)}`;
                            }
                        }
                        
                        return `
                            <tr>
                                <td><span class="symbol">${group.symbol}</span></td>
                                <td><span class="side ${sideClass}">${sideText}</span></td>
                                <td><span class="stop-loss">${stopLossText}</span></td>
                                <td><span class="current-price">${currentPriceText}</span></td>
                                <td><span class="take-profit">${takeProfitText}</span></td>
                                <td>${group.quantity}</td>
                                <td><span class="order-status status-active">活跃</span></td>
                                <td>${createdTime}</td>
                            </tr>
                        `;
                    });
                
                priceOrdersBody.innerHTML = rows.join('');
            }
            
        } catch (error) {
            console.error('加载条件单数据失败:', error);
        }
    }

    // 加载交易记录
    async loadTradesData() {
        try {
            const response = await fetch('/api/completed-trades?limit=50');
            const data = await response.json();
            
            if (data.error) {
                console.error('API错误:', data.error);
                return;
            }

            const tradesBody = document.getElementById('trades-body');
            const countEl = document.getElementById('tradesCount');
            
            if (!data.trades || data.trades.length === 0) {
                if (tradesBody) {
                    tradesBody.innerHTML = '<tr><td colspan="11" class="empty-state">暂无交易记录</td></tr>';
                }
                if (countEl) {
                    countEl.textContent = '';
                }
                return;
            }
            
            if (countEl) {
                countEl.textContent = `(最近${data.trades.length}条)`;
            }
            
            if (tradesBody) {
                tradesBody.innerHTML = data.trades.map(trade => {
                    // 平仓时间
                    const closeDate = new Date(trade.closeTime);
                    const timeStr = `${String(closeDate.getMonth() + 1).padStart(2, '0')}/${String(closeDate.getDate()).padStart(2, '0')} ${String(closeDate.getHours()).padStart(2, '0')}:${String(closeDate.getMinutes()).padStart(2, '0')}`;
                    
                    // 方向显示
                    const sideText = trade.side === 'long' ? 'LONG' : 'SHORT';
                    const sideClass = trade.side === 'long' ? 'long' : 'short';
                    
                    // 数量显示 - 使用USDT格式化（保留4位小数）
                    const quantityText = formatUSDT(trade.quantity, 4);
                    
                    // 盈亏显示
                    const pnl = trade.pnl || 0;
                    const pnlClass = pnl >= 0 ? 'profit' : 'loss';
                    const pnlText = pnl >= 0 ? `+$${formatUSDT(pnl)}` : `-$${formatUSDT(Math.abs(pnl))}`;
                    
                    // 平仓原因显示 - 与后端 accountManagement.ts 保持一致的映射
                    let closeReasonText = '未记录';
                    let closeReasonClass = 'close-reason-unknown';
                    if (trade.closeReason) {
                        const reasonMap = {
                            'stop_loss_triggered': { text: '止损触发', class: 'close-reason-sl' },
                            'take_profit_triggered': { text: '止盈触发', class: 'close-reason-tp' },
                            'stop_loss': { text: '止损触发', class: 'close-reason-sl' },
                            'take_profit': { text: '止盈触发', class: 'close-reason-tp' },
                            'manual_close': { text: 'AI手动', class: 'close-reason-manual' },
                            'ai_decision': { text: 'AI主动', class: 'close-reason-ai' },
                            'trend_reversal': { text: '趋势反转', class: 'close-reason-reversal' },
                            'forced_close': { text: '系统强制', class: 'close-reason-forced' },
                            'partial_close': { text: '分批止盈', class: 'close-reason-partial' },
                            'peak_drawdown': { text: '峰值回撤', class: 'close-reason-peak' },
                            'time_limit': { text: '持仓到期', class: 'close-reason-time' },
                            'trailing_stop': { text: '移动止损', class: 'close-reason-sl' },
                            'system_recovered': { text: '系统补录', class: 'close-reason-other' },
                        };
                        
                        const mapping = reasonMap[trade.closeReason];
                        if (mapping) {
                            closeReasonText = mapping.text;
                            closeReasonClass = mapping.class;
                        } else {
                            closeReasonText = trade.closeReason;
                            closeReasonClass = 'close-reason-other';
                        }
                    }
                    
                    return `
                        <tr>
                            <td>${timeStr}</td>
                            <td><span class="symbol">${trade.symbol}</span></td>
                            <td><span class="side ${sideClass}">${sideText}</span></td>
                            <td>${trade.leverage}x</td>
                            <td>$${formatPriceBySymbol(trade.symbol, trade.openPrice)}</td>
                            <td>$${formatPriceBySymbol(trade.symbol, trade.closePrice)}</td>
                            <td>${quantityText}</td>
                            <td>${trade.holdingTime}</td>
                            <td>$${formatUSDT(trade.totalFee)}</td>
                            <td><span class="${pnlClass}">${pnlText}</span></td>
                            <td><span class="close-reason ${closeReasonClass}">${closeReasonText}</span></td>
                        </tr>
                    `;
                }).join('');
            }
            
        } catch (error) {
            console.error('加载交易记录失败:', error);
        }
    }

    // 加载 AI 决策日志 - 显示最新一条完整内容
    async loadLogsData(offset = 0) {
        try {
            // 加载更多决策以支持导航（最新的50条）
            const response = await fetch('/api/logs?limit=50');
            const data = await response.json();
            
            if (data.error) {
                console.error('API错误:', data.error);
                return;
            }

            const decisionContent = document.getElementById('decision-content');
            const decisionMeta = document.getElementById('decision-meta');
            const prevBtn = document.getElementById('prevDecisionBtn');
            const nextBtn = document.getElementById('nextDecisionBtn');
            
            // 保存所有决策数据供导航使用
            this.allDecisions = data.logs || [];
            
            // 初始化或更新当前索引
            if (!this.hasOwnProperty('currentDecisionIndex')) {
                this.currentDecisionIndex = offset;
            }
            
            if (this.allDecisions.length > 0) {
                // 确保索引在有效范围内
                if (this.currentDecisionIndex >= this.allDecisions.length) {
                    this.currentDecisionIndex = this.allDecisions.length - 1;
                }
                if (this.currentDecisionIndex < 0) {
                    this.currentDecisionIndex = 0;
                }
                
                const log = this.allDecisions[this.currentDecisionIndex];
                
                // 更新决策元信息
                if (decisionMeta) {
                    const timestamp = new Date(log.timestamp).toLocaleString('zh-CN', {
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit'
                    });
                    
                    decisionMeta.innerHTML = `
                        <span class="decision-time">${timestamp}</span>
                    `;
                }
                
                // 更新决策详细内容
                if (decisionContent) {
                    const decision = log.decision || log.actionsTaken || '暂无决策内容';
                    // 使用 marked 库将 markdown 转换为 HTML
                    const htmlContent = marked.parse(decision);
                    
                    decisionContent.innerHTML = `<div class="decision-text markdown-content">${htmlContent}</div>`;
                }
                
                // 更新导航按钮状态
                if (prevBtn) {
                    prevBtn.disabled = this.currentDecisionIndex >= this.allDecisions.length - 1;
                }
                if (nextBtn) {
                    nextBtn.disabled = this.currentDecisionIndex <= 0;
                }
            } else {
                if (decisionContent) {
                    decisionContent.innerHTML = '<p class="no-data">暂无 AI 决策记录</p>';
                }
                if (decisionMeta) {
                    decisionMeta.innerHTML = '<span class="decision-time">无数据</span>';
                }
                if (prevBtn) prevBtn.disabled = true;
                if (nextBtn) nextBtn.disabled = true;
            }
            
        } catch (error) {
            console.error('加载日志失败:', error);
            const decisionContent = document.getElementById('decision-content');
            if (decisionContent) {
                decisionContent.innerHTML = `<p class="error">加载失败: ${error.message}</p>`;
            }
        }
    }
    
    // 查看上一条决策
    showPreviousDecision() {
        if (this.allDecisions && this.currentDecisionIndex < this.allDecisions.length - 1) {
            this.currentDecisionIndex++;
            this.updateDecisionDisplay();
        }
    }
    
    // 查看下一条决策
    showNextDecision() {
        if (this.allDecisions && this.currentDecisionIndex > 0) {
            this.currentDecisionIndex--;
            this.updateDecisionDisplay();
        }
    }
    
    // 更新决策显示（不重新加载数据）
    updateDecisionDisplay() {
        if (!this.allDecisions || this.allDecisions.length === 0) {
            return;
        }
        
        const decisionContent = document.getElementById('decision-content');
        const decisionMeta = document.getElementById('decision-meta');
        const prevBtn = document.getElementById('prevDecisionBtn');
        const nextBtn = document.getElementById('nextDecisionBtn');
        
        const log = this.allDecisions[this.currentDecisionIndex];
        
        // 更新决策元信息
        if (decisionMeta) {
            const timestamp = new Date(log.timestamp).toLocaleString('zh-CN', {
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit'
            });
            
            decisionMeta.innerHTML = `
                <span class="decision-time">${timestamp}</span>
            `;
        }
        
        // 更新决策详细内容
        if (decisionContent) {
            const decision = log.decision || log.actionsTaken || '暂无决策内容';
            // 使用 marked 库将 markdown 转换为 HTML
            const htmlContent = marked.parse(decision);
            
            decisionContent.innerHTML = `<div class="decision-text markdown-content">${htmlContent}</div>`;
        }
        
        // 更新导航按钮状态
        if (prevBtn) {
            prevBtn.disabled = this.currentDecisionIndex >= this.allDecisions.length - 1;
        }
        if (nextBtn) {
            nextBtn.disabled = this.currentDecisionIndex <= 0;
        }
    }

    // 加载顶部 Ticker 价格（从 API 获取）
    async loadTickerPrices() {
        try {
            // 先获取交易品种列表
            const symbolsResponse = await fetch('/api/trading-symbols');
            const symbolsData = await symbolsResponse.json();
            
            if (symbolsData.error) {
                console.error('获取交易品种列表失败:', symbolsData.error);
                return;
            }
            
            const symbols = symbolsData.symbols;
            
            // 如果 ticker 为空，先创建 ticker 项
            const tickerContainer = document.getElementById('ticker');
            if (tickerContainer && tickerContainer.children.length === 0) {
                symbols.forEach(symbol => {
                    const tickerItem = document.createElement('div');
                    tickerItem.className = 'ticker-item';
                    tickerItem.innerHTML = `
                        <span class="crypto-name">${symbol}</span>
                        <span class="crypto-price" data-symbol="${symbol}">$0.00</span>
                    `;
                    tickerContainer.appendChild(tickerItem);
                });
                
                // 重新触发滚动效果
                this.duplicateTicker();
            }
            
            // 获取价格数据
            const pricesResponse = await fetch('/api/prices');
            const pricesData = await pricesResponse.json();
            
            if (pricesData.error) {
                console.error('获取价格失败:', pricesData.error);
                return;
            }
            
            // 更新价格缓存
            Object.entries(pricesData.prices).forEach(([symbol, price]) => {
                this.cryptoPrices.set(symbol, price);
            });
            
            // 更新显示
            this.updateTickerPrices();
        } catch (error) {
            console.error('加载 Ticker 价格失败:', error);
        }
    }

    // 更新价格滚动条
    updateTickerPrices() {
        this.cryptoPrices.forEach((price, symbol) => {
            const priceElements = document.querySelectorAll(`[data-symbol="${symbol}"]`);
            priceElements.forEach(el => {
                el.textContent = '$' + formatPriceBySymbol(symbol, price);
            });
        });
    }

    // 启动数据更新
    startDataUpdates() {
        // 每10秒更新价格和持仓数据（确保价格先更新）
        setInterval(async () => {
            // 先更新价格缓存
            await this.loadTickerPrices();
            // 再更新持仓和条件单（使用最新价格）
            await Promise.all([
                this.loadAccountData(),
                this.loadPositionsData(),
                this.loadPriceOrdersData()
            ]);
            this.updateLastUpdateTime();
        }, 10000);

        // 每10秒更新交易记录、日志和交易统计
        setInterval(async () => {
            await Promise.all([
                this.loadTradesData(),
                this.loadLogsData(),
                this.loadTradingStats()
            ]);
        }, 10000);

        // 每10秒更新资产曲线图表
        setInterval(async () => {
            await this.updateEquityChart();
        }, 10000);

        // 每3秒更新终端日志
        this.loadTerminalLogs();
        setInterval(async () => {
            await this.loadTerminalLogs();
        }, 3000);

        // 每60秒更新系统健康状态
        this.updateHealthStatus();
        setInterval(async () => {
            await this.updateHealthStatus();
        }, 60000);
    }

    // 更新系统健康状态
    async updateHealthStatus() {
        try {
            const response = await fetch('/api/health');
            const data = await response.json();
            
            const healthIndicator = document.getElementById('health-indicator');
            const healthLight = document.getElementById('health-light');
            const healthText = document.getElementById('health-text');
            
            if (!healthIndicator || !healthLight) {
                return;
            }
            
            // 移除所有状态类
            healthIndicator.classList.remove('healthy', 'warning', 'error');
            healthLight.classList.remove('healthy', 'warning', 'error');
            
            // 优先检查熔断器状态（即使系统healthy，如果使用缓存也应显示黄色告警）
            if (data.circuitBreaker && data.circuitBreaker.isOpen) {
                healthIndicator.classList.add('warning');
                healthLight.classList.add('warning');
                if (healthText) healthText.textContent = '缓存模式';
                const reason = data.circuitBreaker.reason || '未知原因';
                const remaining = data.circuitBreaker.remainingSeconds 
                    ? `，剩余 ${data.circuitBreaker.remainingSeconds} 秒` 
                    : '';
                healthIndicator.title = `⚠️ 使用缓存数据：${reason}${remaining}\n系统正在使用历史缓存数据，价格可能有延迟`;
            }
            // 根据健康检查结果设置状态
            else if (data.healthy) {
                healthIndicator.classList.add('healthy');
                healthLight.classList.add('healthy');
                if (healthText) healthText.textContent = '运行正常';
                healthIndicator.title = '系统运行正常';
            } else if (data.issues && data.issues.length > 0) {
                healthIndicator.classList.add('error');
                healthLight.classList.add('error');
                if (healthText) healthText.textContent = '系统异常';
                healthIndicator.title = `严重问题: ${data.issues.length}个\n${data.issues.join('\n')}`;
            } else if (data.warnings && data.warnings.length > 0) {
                healthIndicator.classList.add('warning');
                healthLight.classList.add('warning');
                if (healthText) healthText.textContent = '有警告';
                healthIndicator.title = `警告: ${data.warnings.length}个\n${data.warnings.join('\n')}`;
            } else {
                if (healthText) healthText.textContent = '状态未知';
                healthIndicator.title = '无法获取系统状态';
            }
        } catch (error) {
            console.error('更新健康状态失败:', error);
            
            const healthIndicator = document.getElementById('health-indicator');
            const healthLight = document.getElementById('health-light');
            const healthText = document.getElementById('health-text');
            
            if (healthIndicator && healthLight) {
                healthIndicator.classList.remove('healthy', 'warning');
                healthIndicator.classList.add('error');
                healthLight.classList.remove('healthy', 'warning');
                healthLight.classList.add('error');
                if (healthText) healthText.textContent = '连接失败';
                healthIndicator.title = '无法连接到健康检查服务';
            }
        }
    }

    // 初始化选项卡（简化版，只有一个选项卡）
    initTabs() {
        // 初始化TAB切换功能
        const tabButtons = document.querySelectorAll('.tab-button');
        const tabContents = document.querySelectorAll('.tab-content');

        tabButtons.forEach(button => {
            button.addEventListener('click', () => {
                const targetTab = button.getAttribute('data-tab');
                
                // 移除所有active类
                tabButtons.forEach(btn => btn.classList.remove('active'));
                tabContents.forEach(content => content.classList.remove('active'));
                
                // 添加active类到当前选中的tab
                button.classList.add('active');
                const targetContent = document.getElementById(`tab-${targetTab}`);
                if (targetContent) {
                    targetContent.classList.add('active');
                }
                
                // 如果切换到止盈止损tab，加载数据
                if (targetTab === 'price-orders') {
                    this.loadPriceOrdersData();
                }
            });
        });
    }

    // 复制 ticker 内容实现无缝滚动，并按端选择 CSS / JS 滚动方案
    duplicateTicker() {
        const ticker = document.getElementById('ticker');
        if (ticker && ticker.dataset.duplicated !== 'true' && ticker.querySelector('.ticker-item')) {
            const tickerContent = Array.from(ticker.querySelectorAll('.ticker-item'))
                .map(item => item.outerHTML)
                .join('');
            if (!tickerContent) return;
            ticker.innerHTML = tickerContent + tickerContent + tickerContent;
            ticker.dataset.duplicated = 'true';
        }
        this.syncTickerScroll();
    }

    shouldUseJsTickerMarquee() {
        return window.matchMedia('(max-width: 768px)').matches;
    }

    stopTickerMarquee() {
        if (this.tickerMarqueeId !== null) {
            cancelAnimationFrame(this.tickerMarqueeId);
            this.tickerMarqueeId = null;
        }
    }

    syncTickerScroll() {
        const ticker = document.getElementById('ticker');
        if (!ticker || ticker.dataset.duplicated !== 'true') return;

        this.stopTickerMarquee();

        if (this.shouldUseJsTickerMarquee()) {
            ticker.classList.add('ticker-js-scroll');
            ticker.style.animation = 'none';
            ticker.style.transform = 'translate3d(0, 0, 0)';

            let offset = 0;
            const speed = 0.45;
            let lastTime = performance.now();

            const step = (now) => {
                const loopWidth = ticker.scrollWidth / 3;
                if (loopWidth <= 0) {
                    this.tickerMarqueeId = requestAnimationFrame(step);
                    return;
                }

                const delta = Math.min(now - lastTime, 32);
                lastTime = now;
                offset += speed * (delta / 16);
                if (offset >= loopWidth) {
                    offset -= loopWidth;
                }
                ticker.style.transform = `translate3d(${-offset}px, 0, 0)`;
                this.tickerMarqueeId = requestAnimationFrame(step);
            };

            this.tickerMarqueeId = requestAnimationFrame(step);
            return;
        }

        ticker.classList.remove('ticker-js-scroll');
        ticker.style.animation = '';
        ticker.style.transform = '';
    }

    initTickerResizeHandler() {
        if (this.tickerResizeHandler) return;

        let resizeTimer;
        const handleTickerLayoutChange = () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => this.syncTickerScroll(), 150);
        };

        this.tickerResizeHandler = handleTickerLayoutChange;
        window.addEventListener('resize', this.tickerResizeHandler);
        window.addEventListener('orientationchange', this.tickerResizeHandler);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                handleTickerLayoutChange();
            }
        });
    }

    // 初始化聊天功能（已移除）
    initChat() {
        // 聊天功能已移除
    }
    
    // 初始化决策导航
    initDecisionNavigation() {
        const prevBtn = document.getElementById('prevDecisionBtn');
        const nextBtn = document.getElementById('nextDecisionBtn');
        
        if (prevBtn) {
            prevBtn.addEventListener('click', () => {
                this.showPreviousDecision();
            });
        }
        
        if (nextBtn) {
            nextBtn.addEventListener('click', () => {
                this.showNextDecision();
            });
        }
    }
    
    // 初始化资产曲线图表
    async initEquityChart() {
        const ctx = document.getElementById('equityChart');
        if (!ctx) {
            console.error('未找到图表canvas元素');
            return;
        }
        const isHeroChart = ctx.closest('.hero-chart-container');

        // 加载历史数据
        const historyData = await this.loadEquityHistory();
        
        console.log('资产历史数据:', historyData);
        
        if (!historyData || historyData.length === 0) {
            console.log('暂无历史数据，图表将在有数据后显示');
            // 显示提示信息
            const container = ctx.parentElement;
            if (container) {
                const message = document.createElement('div');
                message.className = 'no-data';
                message.style.cssText = 'position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); color: #64748b; text-align: center;';
                message.innerHTML = '暂无历史数据<br><small style="color: #94a3b8;">系统将每 10 秒自动记录账户资产</small>';
                container.appendChild(message);
            }
            return;
        }

        // 创建图表
        const chartContext = ctx.getContext('2d');
        const equityGradient = chartContext.createLinearGradient(0, 0, 0, ctx.parentElement?.clientHeight || 220);
        equityGradient.addColorStop(0, 'rgba(47, 102, 246, 0.24)');
        equityGradient.addColorStop(0.62, 'rgba(20, 168, 160, 0.08)');
        equityGradient.addColorStop(1, 'rgba(20, 168, 160, 0)');

        this.equityChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: historyData.map(d => {
                    const date = new Date(d.timestamp);
                    return date.toLocaleString('zh-CN', {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit'
                    });
                }),
                datasets: [
                    {
                        label: '总资产 (USDT)',
                        data: historyData.map(d => Number(Number(d.totalValue).toFixed(2))),
                        borderColor: '#2f66f6',
                        backgroundColor: equityGradient,
                        borderWidth: isHeroChart ? 3 : 2,
                        fill: true,
                        tension: 0.42,
                        pointRadius: 0,
                        pointHoverRadius: isHeroChart ? 3 : 0,
                        pointHitRadius: 16,
                        pointBackgroundColor: '#ffffff',
                        pointBorderColor: '#2f66f6',
                        pointBorderWidth: 2
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                layout: {
                    padding: isHeroChart
                        ? { top: 12, right: 12, bottom: 4, left: 10 }
                        : { top: 0, right: 0, bottom: 0, left: 0 }
                },
                interaction: {
                    intersect: false,
                    mode: 'index'
                },
                plugins: {
                    legend: {
                        display: !isHeroChart,
                        position: 'top',
                        labels: {
                            color: '#475569',
                            usePointStyle: true,
                            padding: 15,
                            font: { family: "'PingFang SC', sans-serif", size: 12 }
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(255, 255, 255, 0.98)',
                        titleColor: '#1e293b',
                        bodyColor: '#475569',
                        borderColor: 'rgba(79, 110, 247, 0.25)',
                        borderWidth: 1,
                        padding: 12,
                        displayColors: !isHeroChart,
                        callbacks: {
                            label: function(context) {
                                let label = context.dataset.label || '';
                                if (label) {
                                    label += ': ';
                                }
                                if (context.parsed.y !== null) {
                                    label += '$' + context.parsed.y;
                                }
                                return label;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        display: !isHeroChart,
                        border: { display: false },
                        grid: {
                            display: !isHeroChart,
                            color: 'rgba(100, 116, 139, 0.12)',
                            drawBorder: false
                        },
                        ticks: {
                            color: '#64748b',
                            maxRotation: 45,
                            minRotation: 0,
                            maxTicksLimit: 10
                        }
                    },
                    y: {
                        display: !isHeroChart,
                        position: 'left',
                        border: { display: false },
                        grid: {
                            display: !isHeroChart,
                            color: 'rgba(100, 116, 139, 0.12)',
                            drawBorder: false
                        },
                        ticks: {
                            color: '#64748b',
                            callback: function(value) {
                                return '$' + formatUSDT(value);
                            }
                        }
                    }
                }
            }
        });
    }

    // 加载资产历史数据
    async loadEquityHistory() {
        try {
            // 获取全部历史数据
            const response = await fetch(`/api/history`);
            const data = await response.json();
            
            if (data.error) {
                console.error('API错误:', data.error);
                return [];
            }
            
            return data.history || [];
        } catch (error) {
            console.error('加载资产历史数据失败:', error);
            return [];
        }
    }

    // 更新资产曲线图表
    async updateEquityChart() {
        if (!this.equityChart) {
            await this.initEquityChart();
            return;
        }

        const historyData = await this.loadEquityHistory();
        
        if (!historyData || historyData.length === 0) {
            return;
        }

        // 更新图表数据
        this.equityChart.data.labels = historyData.map(d => {
            const date = new Date(d.timestamp);
            return date.toLocaleString('zh-CN', {
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit'
            });
        });
        
        this.equityChart.data.datasets[0].data = historyData.map(d => 
            Number(Number(d.totalValue).toFixed(2))
        );
        
        // 固定不显示圆点
        this.equityChart.data.datasets[0].pointRadius = 0;
        
        this.equityChart.update('none'); // 无动画更新
    }

    // 更新风险状态
    updateRiskStatus(marginRatio) {
        const riskStatusEl = document.querySelector('.risk-status');
        const statusLabelEl = document.querySelector('.status-label');
        const statusDescEl = document.getElementById('risk-status-desc');
        
        if (!riskStatusEl || !statusLabelEl || !statusDescEl) return;
        
        // 移除所有状态类
        riskStatusEl.classList.remove('safe', 'warning', 'danger');
        
        if (marginRatio < 50) {
            // 安全状态
            riskStatusEl.classList.add('safe');
            statusLabelEl.textContent = '风险状态：安全';
            statusDescEl.textContent = '保证金比率低于50%为安全，超过80%需警惕';
        } else if (marginRatio < 80) {
            // 警告状态
            riskStatusEl.classList.add('warning');
            statusLabelEl.textContent = '风险状态：警告';
            statusDescEl.textContent = '保证金比率在50%-80%之间，建议关注仓位';
        } else {
            // 危险状态
            riskStatusEl.classList.add('danger');
            statusLabelEl.textContent = '风险状态：危险';
            statusDescEl.textContent = '保证金比率超过80%，强烈建议降低仓位！';
        }
    }

    // 加载交易统计数据
    async loadTradingStats() {
        try {
            const [statsResponse, tradesResponse, accountResponse] = await Promise.all([
                fetch('/api/stats'),
                fetch('/api/completed-trades?limit=1000'),
                fetch('/api/account')
            ]);
            
            const stats = await statsResponse.json();
            const trades = await tradesResponse.json();
            const account = await accountResponse.json();
            
            if (stats.error) {
                console.error('统计 API 错误:', stats.error);
            }
            if (trades.error) {
                console.error('交易历史 API 错误:', trades.error);
                return;
            }
            if (account.error) {
                console.warn('账户 API 错误，使用默认初始资金计算衍生指标:', account.error);
            }

            const tradeList = trades.trades || [];
            const initialBalance = account.initialBalance || this.accountData?.initialBalance || 100;
            const totalTrades = stats.totalTrades ?? tradeList.length;
            const winRate = stats.winRate ?? (totalTrades > 0
                ? (tradeList.filter(t => t.pnl > 0).length / totalTrades) * 100
                : 0);
            const totalPnl = stats.totalPnl ?? tradeList.reduce((sum, t) => sum + (t.pnl || 0), 0);
            const losingTrades = tradeList.filter(t => (t.pnl || 0) < 0);
            const maxLoss = stats.maxLoss ?? (losingTrades.length > 0
                ? Math.min(...losingTrades.map(t => t.pnl))
                : 0);
            
            // 基础统计
            this.updateStatValue('stat-win-rate', totalTrades > 0 ? `${formatPercent(winRate, 1)}%` : '暂无');
            this.updateStatValue('stat-total-trades', totalTrades > 0 ? totalTrades : '0');
            this.updateStatValue(
                'stat-max-loss',
                losingTrades.length > 0 ? this.formatPnl(maxLoss) : '暂无'
            );
            
            const avgPnl = totalTrades > 0 ? totalPnl / totalTrades : 0;
            this.updateStatValue('stat-avg-pnl', totalTrades > 0 ? this.formatPnl(avgPnl) : '暂无');
            
            // 计算累计盈利和亏损
            let totalProfit = 0;
            let totalLoss = 0;
            let totalFee = 0;
            let totalLeverage = 0;
            let leverageCount = 0;
            let totalDurationSeconds = 0;
            const symbolCounts = {};
            const directionCounts = { long: 0, short: 0 };
            
            if (tradeList.length > 0) {
                tradeList.forEach(trade => {
                    if (trade.pnl > 0) {
                        totalProfit += trade.pnl;
                    } else if (trade.pnl < 0) {
                        totalLoss += Math.abs(trade.pnl);
                    }
                    
                    totalFee += trade.totalFee || 0;
                    
                    if (trade.leverage) {
                        totalLeverage += trade.leverage;
                        leverageCount++;
                    }
                    
                    // 统计持仓时长（将字符串转换为秒数）
                    if (trade.holdingTime) {
                        const duration = this.parseDuration(trade.holdingTime);
                        totalDurationSeconds += duration;
                    }
                    
                    // 统计交易对
                    symbolCounts[trade.symbol] = (symbolCounts[trade.symbol] || 0) + 1;
                    
                    // 统计方向
                    if (trade.side === 'long') {
                        directionCounts.long++;
                    } else if (trade.side === 'short') {
                        directionCounts.short++;
                    }
                });
            }
            
            this.updateStatValue('stat-total-profit', totalProfit > 0 ? `+$${formatUSDT(totalProfit)}` : '$0.00');
            this.updateStatValue('stat-total-loss', totalLoss > 0 ? `-$${formatUSDT(totalLoss)}` : '$0.00');
            this.updateStatValue('stat-total-fee', `$${formatUSDT(totalFee)}`);
            
            // 计算平均杠杆
            const avgLeverage = leverageCount > 0 ? totalLeverage / leverageCount : 0;
            this.updateStatValue(
                'stat-avg-leverage',
                leverageCount > 0 ? `${formatPercent(avgLeverage, 1)}x` : '暂无'
            );
            
            // 利润因子 = 累计盈利 / 累计亏损（比值，不是百分比）
            const profitFactorProfit = stats.totalProfit ?? totalProfit;
            const profitFactorLoss = stats.totalLoss ?? totalLoss;
            const profitFactorText = stats.profitFactor != null && Number.isFinite(stats.profitFactor)
                ? stats.profitFactor.toFixed(2)
                : formatProfitFactor(profitFactorProfit, profitFactorLoss);
            this.updateStatValue('stat-profit-factor', profitFactorText);
            
            // 计算平均持仓时长
            const avgDuration = tradeList.length > 0 ? totalDurationSeconds / tradeList.length : 0;
            this.updateStatValue(
                'stat-avg-duration',
                tradeList.length > 0 ? this.formatDuration(avgDuration) : '暂无'
            );
            
            // 计算夏普比率（至少需要 2 笔交易）
            const sharpeRatio = this.calculateSharpe(tradeList, initialBalance);
            this.updateStatValue(
                'stat-sharpe',
                tradeList.length >= 2 ? formatPercent(sharpeRatio) : '样本不足'
            );
            
            // 计算最大回撤
            const maxDrawdown = this.calculateMaxDrawdown(tradeList, initialBalance);
            this.updateStatValue(
                'stat-max-drawdown',
                tradeList.length > 0 ? `${formatPercent(maxDrawdown, 1)}%` : '暂无'
            );
            
            // 更新方向分布
            const directionTotal = directionCounts.long + directionCounts.short;
            const longPercent = directionTotal > 0 ? (directionCounts.long / directionTotal * 100) : 0;
            const shortPercent = directionTotal > 0 ? (directionCounts.short / directionTotal * 100) : 0;
            const neutralPercent = (100 - longPercent - shortPercent);
            
            document.getElementById('stat-long-percent').textContent = `${formatPercent(longPercent, 1)}%`;
            document.getElementById('stat-short-percent').textContent = `${formatPercent(shortPercent, 1)}%`;
            document.getElementById('stat-neutral-percent').textContent = `${formatPercent(neutralPercent, 1)}%`;
            
            // 计算 HHI（赫芬达尔-赫希曼指数）来衡量交易集中度
            // HHI = Σ(市场份额%)^2，范围0-10000
            // 0-1500: 低集中度（分散）
            // 1500-2500: 中等集中度
            // 2500+: 高集中度
            let hhi = 0;
            if (totalTrades > 0) {
                Object.values(symbolCounts).forEach(count => {
                    const marketShare = (count / totalTrades) * 100;
                    hhi += marketShare * marketShare;
                });
            }
            
            // 判断集中度级别
            let concentrationLevel = '';
            if (hhi < 1500) {
                concentrationLevel = '分散';
            } else if (hhi < 2500) {
                concentrationLevel = '中等';
            } else {
                concentrationLevel = '集中';
            }
            
            // 更新 HHI 标签
            const hhiLabelEl = document.getElementById('stat-hhi-label');
            if (hhiLabelEl) {
                hhiLabelEl.textContent = ` · HHI ${formatPercent(hhi / 100)} · ${concentrationLevel}`;
            }
            
            // 更新交易对偏好（TOP 5）
            const topPairs = Object.entries(symbolCounts)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([symbol, count]) => {
                    const percent = totalTrades > 0 ? (count / totalTrades * 100) : 0;
                    return `${symbol} ${formatPercent(percent, 1)}%`;
                })
                .join('  ');
            
            this.updateStatValue('stat-top-pairs', topPairs || (totalTrades > 0 ? '暂无数据' : '暂无交易'));
            
        } catch (error) {
            console.error('加载交易统计失败:', error);
        }
    }
    
    // 辅助方法：格式化盈亏显示
    formatPnl(value) {
        if (value >= 0) {
            return `+$${formatUSDT(value)}`;
        } else {
            return `-$${formatUSDT(Math.abs(value))}`;
        }
    }
    
    // 辅助方法：解析持仓时长字符串为秒数
    parseDuration(durationStr) {
        let seconds = 0;
        const dayMatch = durationStr.match(/(\d+)天/);
        const hourMatch = durationStr.match(/(\d+)(小时|时)/);
        const minMatch = durationStr.match(/(\d+)分/);
        
        if (dayMatch) seconds += parseInt(dayMatch[1]) * 86400;
        if (hourMatch) seconds += parseInt(hourMatch[1]) * 3600;
        if (minMatch) seconds += parseInt(minMatch[1]) * 60;
        
        return seconds;
    }
    
    // 辅助方法：格式化秒数为可读时长
    formatDuration(seconds) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        
        if (hours >= 24) {
            const days = Math.floor(hours / 24);
            const remainHours = hours % 24;
            return `${days}天${remainHours}小时${minutes}分`;
        } else if (hours > 0) {
            return `${hours}小时${minutes}分`;
        } else {
            return `${minutes}分`;
        }
    }
    
    // 辅助方法：计算夏普比率
    calculateSharpe(trades, initialBalance) {
        if (!trades || trades.length < 2) return 0;
        
        // 计算每笔交易的收益率
        const returns = trades.map(t => (t.pnl || 0) / initialBalance);
        
        // 计算平均收益率
        const avgReturn = returns.reduce((sum, r) => sum + r, 0) / returns.length;
        
        // 计算标准差
        const variance = returns.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0) / returns.length;
        const stdDev = Math.sqrt(variance);
        
        // 夏普比率 = 平均收益 / 标准差（假设无风险收益率为0）
        return stdDev > 0 ? avgReturn / stdDev : 0;
    }
    
    // 辅助方法：计算最大回撤
    calculateMaxDrawdown(trades, initialBalance) {
        if (!trades || trades.length === 0) return 0;
        
        let equity = initialBalance;
        let peak = initialBalance;
        let maxDrawdown = 0;
        
        // 按时间排序
        const sortedTrades = [...trades].sort((a, b) => 
            new Date(a.closeTime) - new Date(b.closeTime)
        );
        
        sortedTrades.forEach(trade => {
            equity += (trade.pnl || 0);
            
            if (equity > peak) {
                peak = equity;
            }
            
            const drawdown = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
            if (drawdown > maxDrawdown) {
                maxDrawdown = drawdown;
            }
        });
        
        return maxDrawdown;
    }
    
    // 辅助方法：更新统计值（带动画效果）
    updateStatValue(elementId, value) {
        const element = document.getElementById(elementId);
        if (!element) return;
        
        const oldValue = element.textContent;
        const newValue = String(value); // 统一转换为字符串进行比较
        
        // 如果值没有变化，不更新
        if (oldValue === newValue) return;
        
        // 添加闪烁效果表示数据更新
        element.style.transition = 'background-color 0.3s ease';
        element.style.backgroundColor = 'rgba(59, 130, 246, 0.2)';
        
        // 更新数值
        element.textContent = newValue;
        
        // 根据值添加颜色类
        if (newValue.startsWith('+') && !newValue.includes('%')) {
            element.classList.add('positive');
            element.classList.remove('negative');
        } else if (newValue.startsWith('-')) {
            element.classList.add('negative');
            element.classList.remove('positive');
        }
        
        // 恢复背景色
        setTimeout(() => {
            element.style.backgroundColor = '';
        }, 300);
    }
}

// 初始化监控系统
document.addEventListener('DOMContentLoaded', () => {
    const monitor = new TradingMonitor();
});
