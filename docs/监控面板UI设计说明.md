# 监控面板 UI 设计说明

> 品牌：**灵枢量化 / NexusQuant**  
> 类型：只读监控面板（无用户下单输入）  
> 默认端口：`3100`  
> 前端文件：`public/index.html`、`public/monitor-styles.css`、`public/monitor-script.js`

---

## 一、页面结构总览

```
┌─────────────────────────────────────────────────────┐
│ 顶部导航栏                                           │
├─────────────────────────────────────────────────────┤
│ 行情滚动条（Ticker）                                  │
├──────────────────────────┬──────────────────────────┤
│ 资产曲线（Chart.js）      │ 账户总览                  │
├──────────────────────────┴──────────────────────────┤
│ 交易统计（12 个指标卡片 + 2 个宽卡片）                 │
├─────────────────────────────────────────────────────┤
│ 最新 AI 决策（可翻页）                                │
├─────────────────────────────────────────────────────┤
│ 当前持仓 / 止盈止损（Tab 切换）                       │
├─────────────────────────────────────────────────────┤
│ 系统日志（终端风格）                                  │
├─────────────────────────────────────────────────────┤
│ 交易历史（表格）                                      │
└─────────────────────────────────────────────────────┘
```

### 桌面端网格（参考）

| 行 | 左列 | 右列 |
|----|------|------|
| 1 | 资产曲线 | 账户总览 |
| 2 | 交易统计（跨两列） | |
| 3 | AI 决策（跨两列） | |
| 4 | 持仓 Tab（跨两列） | |
| 5 | 系统日志（跨两列） | |
| 6 | 交易历史（跨两列） | |

---

## 二、各区块详细内容

### 1. 顶部导航栏

| 元素 | DOM ID / Class | 说明 |
|------|----------------|------|
| Logo 标识 | `.logo-mark` | 文字 `NQ` |
| 品牌名 | `.logo-title` / `.logo-subtitle` | 灵枢量化 / NexusQuant |
| 最后更新时间 | `#last-update` | 如 `更新于 02:03:15` |
| 健康状态灯 | `#health-light` | 圆点：绿/黄/红 |
| 健康状态文字 | `#health-text` | 运行正常 / 有警告 / 系统异常 等 |
| 健康容器 | `#health-indicator` | 可 hover 显示 tooltip |

**API：** `GET /api/health`（60 秒刷新）

```json
{
  "healthy": true,
  "issues": ["严重问题列表"],
  "warnings": ["警告列表"],
  "timestamp": "2026-07-05T02:00:00.000Z",
  "circuitBreaker": {
    "isOpen": false,
    "reason": "",
    "remainingSeconds": 0
  }
}
```

**健康状态映射：**

| 条件 | 灯色 | 文字 |
|------|------|------|
| `healthy === true` | 绿 | 运行正常 |
| `circuitBreaker.isOpen` | 黄 | 缓存模式 |
| `issues.length > 0` | 红 | 系统异常 |
| `warnings.length > 0` | 黄 | 有警告 |
| 请求失败 | 红 | 连接失败 |

---

### 2. 行情滚动条

横向无限滚动，展示配置的交易品种实时价格。

| 字段 | 示例 |
|------|------|
| 币种 | BTC、ETH、SOL… |
| 价格 | `$97,234.50` |

**DOM：** `#ticker`（内容动态生成，需复制一份实现无缝滚动）

**API：** `GET /api/prices`

```json
{
  "prices": {
    "BTC": 97234.5,
    "ETH": 3456.7,
    "SOL": 180.2
  }
}
```

**刷新：** 10 秒

---

### 3. 资产曲线

| 项目 | 说明 |
|------|------|
| 图表库 | Chart.js 折线图 |
| 标题 | 资产曲线 |
| X 轴 | 时间 `MM/DD HH:mm` |
| Y 轴 | 总资产 USDT |
| 数据系列 | 单条：`总资产 (USDT)` |

**DOM：** `#equityChart`（`<canvas>`）

**API：** `GET /api/history`（可选 `?limit=N`，默认全部）

```json
{
  "history": [
    {
      "timestamp": "2026-07-05T01:00:00.000Z",
      "totalValue": 1050.32,
      "unrealizedPnl": 15.31,
      "returnPercent": 5.03
    }
  ]
}
```

**刷新：** 10 秒  
**空状态：** 暂无历史数据，系统将每 10 秒自动记录账户资产

---

### 4. 账户总览

#### 4.1 总资产卡片

| 字段 | DOM ID | 计算方式 | 示例 |
|------|--------|----------|------|
| 总资产 | `#account-value` | totalBalance + unrealisedPnl | `$1,065.32` |
| 总盈亏 | `#balance-pnl` | 总资产 - initialBalance | `+$65.32` |
| 盈亏比例 | `#balance-percent` | 百分比 | `(+6.53%)` |

#### 4.2 风险指标

| 字段 | DOM ID | 说明 |
|------|--------|------|
| 保证金比率 | `#margin-ratio` | (总资产 - 可用余额) / 总资产 × 100% |
| 可用余额 | `#available-balance` | USDT |
| 未实现盈亏 | `#unrealised-pnl` | 当前持仓浮盈浮亏 |

#### 4.3 风险状态卡片

| Class | 条件 | 标题 | 描述 DOM |
|-------|------|------|----------|
| `.risk-status.safe` | 保证金比率 < 50% | 风险状态：安全 | `#risk-status-desc` |
| `.risk-status.warning` | 50% – 80% | 风险状态：警告 | |
| `.risk-status.danger` | > 80% | 风险状态：危险 | |

**API：** `GET /api/account`

```json
{
  "totalBalance": 1050.0,
  "availableBalance": 800.0,
  "positionMargin": 250.0,
  "unrealisedPnl": 15.32,
  "returnPercent": 5.0,
  "initialBalance": 1000.0,
  "timestamp": "2026-07-05T02:00:00.000Z"
}
```

**刷新：** 10 秒

---

### 5. 交易统计

共 14 个指标位（12 小卡片 + 2 宽卡片）。

| 指标 | DOM ID | 数据来源 | 示例 |
|------|--------|----------|------|
| 胜率 | `#stat-win-rate` | `/api/stats` | `62.5%` |
| 夏普比率 | `#stat-sharpe` | 前端计算 | `1.25` |
| 交易次数 | `#stat-total-trades` | `/api/stats` | `24` |
| 最大回撤 | `#stat-max-drawdown` | 前端计算 | `8.3%` |
| 单笔平均盈亏 | `#stat-avg-pnl` | 前端计算 | `+$12.50` |
| 单笔最大亏损 | `#stat-max-loss` | `/api/stats` | `-$45.00` |
| 平均杠杆 | `#stat-avg-leverage` | 前端计算 | `5.2x` |
| 总手续费 | `#stat-total-fee` | 前端计算 | `$12.30` |
| 累计盈利 | `#stat-total-profit` | 前端计算 | `+$320.00` |
| 累计亏损 | `#stat-total-loss` | 前端计算 | `-$180.00` |
| 平均持仓时长 | `#stat-avg-duration` | 前端计算 | `2时35分` |
| 利润因子 | `#stat-profit-factor` | 前端计算 | `1.78` |
| 做多占比 | `#stat-long-percent` | 前端计算 | `58.3%` |
| 做空占比 | `#stat-short-percent` | 前端计算 | `41.7%` |
| 空仓占比 | `#stat-neutral-percent` | 前端计算 | `0.0%` |
| 交易对 TOP5 | `#stat-top-pairs` | 前端计算 | `BTC 40% · ETH 30%…` |
| HHI 标签 | `#stat-hhi-label` | 前端计算 | `· HHI 0.20 · 中等` |

**API：**
- `GET /api/stats`
- `GET /api/completed-trades?limit=1000`
- `GET /api/account`

**`/api/stats` 响应：**

```json
{
  "totalTrades": 24,
  "winTrades": 15,
  "lossTrades": 9,
  "winRate": 62.5,
  "totalPnl": 140.5,
  "maxWin": 85.0,
  "maxLoss": -45.0
}
```

**刷新：** 10 秒

---

### 6. 最新 AI 决策

| 元素 | DOM ID | 说明 |
|------|--------|------|
| 上一条 | `#prevDecisionBtn` | 翻页 |
| 下一条 | `#nextDecisionBtn` | 翻页 |
| 时间元信息 | `#decision-meta` | 决策时间 |
| 内容区 | `#decision-content` | Markdown 渲染 |

**API：** `GET /api/logs?limit=50`

```json
{
  "logs": [
    {
      "id": 1,
      "timestamp": "2026-07-05T01:50:00.000Z",
      "iteration": 42,
      "decision": "Markdown 格式的 AI 分析全文...",
      "actionsTaken": "执行的操作摘要",
      "accountValue": 1050.0,
      "positionsCount": 3
    }
  ]
}
```

**刷新：** 10 秒  
**依赖：** marked.js（CDN）  
**交互：** 默认显示最新一条，支持前后翻页 50 条历史

---

### 7. 当前持仓 / 止盈止损（Tab）

**Tab 按钮：** `data-tab="positions"` / `data-tab="price-orders"`  
**Tab 内容：** `#tab-positions` / `#tab-price-orders`

#### Tab 1：当前持仓

Tab 标题动态：`当前持仓(N)`  
**表格 DOM：** `#positions-body`

| 列名 | 字段 | 示例 |
|------|------|------|
| 币种 | symbol | BTC |
| 方向 | side | LONG / SHORT |
| 开仓倍数 | leverage | 10x |
| 开仓价格 | entryPrice | $97,000 |
| 开仓价值 | openValue | $250.00 |
| 当前价格 | currentPrice | $97,234 |
| 未实现盈亏 | unrealizedPnl | +$15.32 |
| 收益率 | 计算值 | +6.1% |

**API：** `GET /api/positions`

```json
{
  "positions": [
    {
      "symbol": "BTC",
      "quantity": 0.01,
      "entryPrice": 97000,
      "currentPrice": 97234,
      "liquidationPrice": 85000,
      "unrealizedPnl": 15.32,
      "leverage": 10,
      "side": "long",
      "openValue": 250,
      "profitTarget": 100000,
      "stopLoss": 95000,
      "openedAt": "2026-07-05T00:00:00.000Z"
    }
  ],
  "count": 1
}
```

#### Tab 2：止盈止损

Tab 标题动态：`止盈止损(N)`（N = 活跃条件单数 / 2）  
**表格 DOM：** `#price-orders-body`

| 列名 | 说明 |
|------|------|
| 币种 | symbol |
| 方向 | LONG / SHORT |
| 止损价格 | 含距当前价偏差 % |
| 当前价格 | 实时价 |
| 止盈价格 | 含偏差 % |
| 数量 | quantity |
| 状态 | 活跃 |
| 创建时间 | MM/DD HH:mm |

**API：** `GET /api/price-orders`（仅 `status=active`）

```json
{
  "priceOrders": [
    {
      "id": 1,
      "symbol": "BTC",
      "side": "long",
      "type": "stop_loss",
      "trigger_price": 95000,
      "quantity": 0.01,
      "status": "active",
      "position_order_id": "xxx",
      "created_at": "2026-07-05T00:00:00.000Z"
    }
  ],
  "count": 2,
  "activeCount": 2
}
```

**刷新：** 10 秒

**手机端建议隐藏列：**
- 持仓：杠杆、开仓价、开仓价值
- 止盈止损：数量、状态、创建时间

---

### 8. 系统日志

| 控件 | DOM ID | 说明 |
|------|--------|------|
| 自动滚动 | `#logs-auto-scroll` | 复选框，默认勾选 |
| 暂停/继续 | `#logs-pause-btn` | 暂停后显示「继续」 |
| 日志容器 | `#terminal-output` | 滚动区域 |

**每行结构（建议两行布局）：**

```
第一行：01:57:52  DBG  price-order-monitor
第二行：检测 3/3 个活跃条件单（已过滤刚创建的）...
```

**级别缩写：** INFO / WARN / ERR / DBG / TRC / FTL

**API：** `GET /api/terminal-logs?limit=300&after=123`

```json
{
  "logs": [
    {
      "id": 665,
      "timestamp": "2026-07-05 01:57:52",
      "level": "debug",
      "name": "price-order-monitor",
      "message": "检测 3/3 个活跃条件单..."
    }
  ]
}
```

**刷新：** 3 秒（增量，`after` 为上次最大 id）  
**注意：** 服务重启后缓冲清空，只显示重启后的日志

---

### 9. 交易历史

标题：`交易历史` + `#tradesCount`（如 `(最近50条)`）  
**表格 DOM：** `#trades-body`

| 列名 | 字段 | 示例 |
|------|------|------|
| 平仓时间 | closeTime | 07/05 01:30 |
| 币种 | symbol | BTC |
| 方向 | side | LONG |
| 杠杆 | leverage | 10x |
| 开仓价格 | openPrice | $97,000 |
| 平仓价格 | closePrice | $98,500 |
| 数量 | quantity | 250.00 |
| 持仓时间 | holdingTime | 2时35分 |
| 手续费 | totalFee | $1.20 |
| 净盈亏 | pnl | +$35.00 |
| 平仓原因 | closeReason | 止损触发 |

**平仓原因映射：**

| 后端值 | 显示文字 | CSS Class |
|--------|----------|-----------|
| stop_loss_triggered | 止损触发 | close-reason-sl |
| take_profit_triggered | 止盈触发 | close-reason-tp |
| manual_close | AI手动 | close-reason-manual |
| ai_decision | AI主动 | close-reason-ai |
| trend_reversal | 趋势反转 | close-reason-reversal |
| forced_close | 系统强制 | close-reason-forced |
| partial_close | 分批止盈 | close-reason-partial |
| peak_drawdown | 峰值回撤 | close-reason-peak |
| time_limit | 持仓到期 | close-reason-time |
| 其他 | 原值 | close-reason-other |

**API：** `GET /api/completed-trades?limit=50`

```json
{
  "trades": [
    {
      "id": 1,
      "symbol": "BTC",
      "side": "long",
      "leverage": 10,
      "openPrice": 97000,
      "closePrice": 98500,
      "quantity": 250,
      "openTime": "2026-07-05T00:00:00.000Z",
      "closeTime": "2026-07-05T02:35:00.000Z",
      "holdingTime": "2时35分",
      "holdingTimeMs": 9300000,
      "totalFee": 1.2,
      "pnl": 35.0,
      "closeReason": "take_profit_triggered"
    }
  ]
}
```

**刷新：** 10 秒

**手机端建议隐藏列：** 开仓价、平仓价、数量、手续费

---

## 三、全部 API 一览

| 接口 | 用途 | 刷新频率 |
|------|------|---------|
| `GET /api/account` | 账户总览 | 10s |
| `GET /api/positions` | 当前持仓 | 10s |
| `GET /api/price-orders` | 止盈止损 | 10s |
| `GET /api/history` | 资产曲线 | 10s |
| `GET /api/completed-trades` | 交易历史 + 扩展统计 | 10s |
| `GET /api/stats` | 基础统计 | 10s |
| `GET /api/logs` | AI 决策 | 10s |
| `GET /api/prices` | 行情 Ticker | 10s |
| `GET /api/terminal-logs` | 系统日志 | 3s |
| `GET /api/health` | 健康状态 | 60s |
| `GET /api/trading-symbols` | 交易品种列表 | 按需 |

---

## 四、配色约定（A 股习惯）

| 含义 | 建议色值 |
|------|----------|
| 盈利 / 做多 | `#dc2626` 红 |
| 亏损 / 做空 | `#16a34a` 绿 |
| 主题强调色 | `#4f6ef7` 靛蓝 |
| 警告 | `#d97706` 橙 |
| 页面背景（浅色） | `#f5f7fb` |
| 卡片背景 | `#ffffff` |
| 主文字 | `#1e293b` |
| 次要文字 | `#64748b` |

**CSS Class 约定：**
- `.profit` / `.positive` → 盈利红
- `.loss` / `.negative` → 亏损绿
- `.side.long` → 做多
- `.side.short` → 做空

---

## 五、关键 DOM ID 速查

做 UI 时若保留 `monitor-script.js`，以下 ID **不可修改**：

```
#last-update
#health-indicator, #health-light, #health-text
#ticker
#equityChart
#stat-win-rate, #stat-sharpe, #stat-total-trades, #stat-max-drawdown
#stat-avg-pnl, #stat-max-loss, #stat-avg-leverage, #stat-total-fee
#stat-total-profit, #stat-total-loss, #stat-avg-duration, #stat-profit-factor
#stat-long-percent, #stat-short-percent, #stat-neutral-percent
#stat-top-pairs, #stat-hhi-label
#decision-content, #decision-meta, #prevDecisionBtn, #nextDecisionBtn
#account-value, #balance-pnl, #balance-percent
#margin-ratio, #available-balance, #unrealised-pnl, #risk-status-desc
#tab-positions, #tab-price-orders, #positions-body, #price-orders-body
#terminal-output, #logs-auto-scroll, #logs-pause-btn
#trades-body, #tradesCount
```

---

## 六、外部依赖

| 库 | 用途 | CDN |
|----|------|-----|
| Chart.js 4.4.1 | 资产曲线 | cdn.jsdelivr.net |
| marked 11.1.1 | AI 决策 Markdown | cdn.jsdelivr.net |

本地工具：`public/price-formatter.js`（`formatUSDT`、`formatPriceBySymbol`、`formatPercent`）

---

## 七、开发建议

### 方案 A：只改样式
1. 复制 `public/ui-template.html` 为新的 `index.html`
2. 编写自己的 CSS
3. 保留 `monitor-script.js` 和 `price-formatter.js` 不变

### 方案 B：前后端一起重做
1. 按本文档 API 契约对接
2. 图表可用 Chart.js / ECharts
3. AI 决策需 Markdown 解析
4. 日志区手机端用两行布局

### 手机端重点
- 表格隐藏次要列
- 日志模块名可截断
- 统计卡片 2 列网格
- 顶部隐藏 `last-update`、缩小健康文字

---

## 八、相关源文件

| 文件 | 作用 |
|------|------|
| `public/index.html` | 当前生产页面 |
| `public/ui-template.html` | 空白结构模板（仅 DOM 骨架） |
| `public/monitor-styles.css` | 当前样式 |
| `public/monitor-script.js` | 数据拉取与渲染逻辑 |
| `public/price-formatter.js` | 数字格式化 |
| `src/api/routes.ts` | 后端 API 实现 |
| `src/utils/logBuffer.ts` | 终端日志缓冲 |
