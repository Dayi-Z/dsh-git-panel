/**
 * git 面板的 React 界面：分支列表（本地/远程，含 ahead/behind，
 * 可切换/拉取/抓取）以及带 lane 的 GitLens 风格提交图谱。
 * @module dsh-git-panel/client/Panel
 */

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { BranchesView, BranchRow, GraphView, OpResult, WorkspaceEntry } from '../core/types.ts'
import type { Envelope, GitPanelApi } from './api.ts'
import { layoutGraph, type LayoutCommit } from './graph.ts'
import { useT } from './i18n.ts'

const STYLE = `
.dsh-gp { --bg:#ffffff; --fg:#24292f; --muted:#6e7781; --border:rgba(128,128,128,0.25);
  --accent:#1976d2; --hover:rgba(0,0,0,0.05); --current:#1a7f37; --danger:#cf222e;
  --panel-bg:#f6f8fa; color:var(--fg); background:var(--bg);
  --dsh-gp-lane-0:#1565c0; --dsh-gp-lane-1:#c62828; --dsh-gp-lane-2:#2e7d32; --dsh-gp-lane-3:#6a1b9a;
  --dsh-gp-lane-4:#00838f; --dsh-gp-lane-5:#e65100; --dsh-gp-lane-6:#4527a0; --dsh-gp-lane-7:#558b2f;
  --dsh-gp-lane-8:#ad1457; --dsh-gp-lane-9:#0277bd; --dsh-gp-lane-10:#ef6c00; --dsh-gp-lane-11:#00695c;
  display:flex; flex-direction:column; height:100%; font-size:13px; }
[data-ds-dark-theme] .dsh-gp { --bg:#1f2328; --fg:#d1d9e0; --muted:#9198a1;
  --border:rgba(255,255,255,0.14); --accent:#58a6ff; --hover:rgba(255,255,255,0.07);
  --current:#3fb950; --danger:#f85149; --panel-bg:#161b22;
  --dsh-gp-lane-0:#58a6ff; --dsh-gp-lane-1:#ff7b72; --dsh-gp-lane-2:#3fb950; --dsh-gp-lane-3:#bc8cff;
  --dsh-gp-lane-4:#39c5cf; --dsh-gp-lane-5:#f0883e; --dsh-gp-lane-6:#a371f7; --dsh-gp-lane-7:#7ee787;
  --dsh-gp-lane-8:#ffa198; --dsh-gp-lane-9:#76e3ea; --dsh-gp-lane-10:#e3b341; --dsh-gp-lane-11:#56d364; }
.dsh-gp * { box-sizing:border-box; }
.dsh-gp-head { display:flex; align-items:center; gap:6px; padding:8px 10px;
  border-bottom:1px solid var(--border); font-weight:600; }
.dsh-gp-head .spacer { flex:1; }
.dsh-gp-btn { border:1px solid var(--border); background:transparent; color:var(--fg);
  border-radius:4px; padding:2px 8px; font-size:11px; cursor:pointer; }
.dsh-gp-btn:hover { background:var(--hover); }
.dsh-gp-btn:disabled { opacity:0.5; cursor:default; }
.dsh-gp-tabs { display:flex; border-bottom:1px solid var(--border); }
.dsh-gp-tab { flex:1; text-align:center; padding:6px 0; cursor:pointer; color:var(--muted); }
.dsh-gp-tab.active { color:var(--accent); border-bottom:2px solid var(--accent); font-weight:600; }
.dsh-gp-body { flex:1; overflow:auto; padding:4px 0; }
.dsh-gp-section { padding:8px 10px 4px; color:var(--muted); font-size:12px; font-weight:600;
  text-transform:uppercase; letter-spacing:0.4px; }
.dsh-gp-row { display:flex; align-items:center; gap:6px; padding:7px 10px; cursor:pointer; }
.dsh-gp-row:hover { background:var(--hover); }
.dsh-gp-row .name { font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.dsh-gp-row .meta { color:var(--muted); font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.dsh-gp-row .spacer { flex:1; }
.dsh-gp-badge { font-size:11px; padding:1px 6px; border-radius:8px; background:var(--panel-bg); color:var(--muted); white-space:nowrap; }
.dsh-gp-badge.current { background:var(--current); color:#fff; }
.dsh-gp-badge.ahead { color:var(--current); }
.dsh-gp-badge.behind { color:var(--accent); }
.dsh-gp-msg { margin:6px 10px; padding:6px 8px; border-radius:4px; font-size:11px;
  background:var(--panel-bg); white-space:pre-wrap; word-break:break-all; }
.dsh-gp-msg.err { border:1px solid var(--danger); color:var(--danger); }
.dsh-gp-msg.ok { border:1px solid var(--current); color:var(--current); }
.dsh-gp-menu-backdrop { position:fixed; inset:0; z-index:950; }
.dsh-gp-menu { position:fixed; z-index:951; min-width:170px; padding:4px;
  background:var(--panel-bg); border:1px solid var(--border); border-radius:8px;
  box-shadow:0 8px 24px rgba(0,0,0,0.18); font-size:12px; }
.dsh-gp-menu-item { padding:6px 10px; border-radius:6px; cursor:pointer; color:var(--fg); white-space:nowrap; }
.dsh-gp-menu-item:hover { background:var(--hover); }
.dsh-gp-menu-item.danger { color:var(--danger); }
.dsh-gp-menu-title { padding:4px 10px 8px; color:var(--muted); font-size:11px; }
.dsh-gp-menu-input { width:100%; box-sizing:border-box; padding:5px 8px; margin-bottom:6px;
  font-size:12px; color:var(--fg); background:var(--bg);
  border:1px solid var(--border); border-radius:6px; outline:none; }
.dsh-gp-menu-input:focus { border-color:var(--accent); }
.dsh-gp-menu-actions { display:flex; gap:6px; padding:2px 2px 4px; }
.dsh-gp-menu-actions .dsh-gp-btn { flex:1; }
.dsh-gp-write { display:flex; flex-direction:column; gap:6px; padding:6px 8px; border-bottom:1px solid var(--border); }
.dsh-gp-write-row { display:flex; gap:6px; align-items:center; }
.dsh-gp-write .dsh-gp-btn { flex:none; }
.dsh-gp-input { flex:1; min-width:0; padding:4px 8px; font-size:12px; color:var(--fg);
  background:var(--panel-bg); border:1px solid var(--border); border-radius:6px; outline:none; }
.dsh-gp-input:focus { border-color:var(--current); }
.dsh-gp-write-status { flex:1; min-width:0; font-size:11px; color:var(--muted);
  white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.dsh-gp-write-stash { font-size:11px; color:var(--muted); white-space:pre-wrap; word-break:break-all; }
.dsh-gp-detail-actions { display:flex; gap:6px; margin-top:6px; }
.dsh-gp-detail-actions .dsh-gp-btn { font-size:11px; padding:2px 8px; }
.dsh-gp-changes { border-top:1px solid var(--border); padding:6px 8px; display:flex; flex-direction:column; gap:4px; }
.dsh-gp-changes-head { display:flex; align-items:center; gap:6px; font-size:11px; color:var(--muted); font-weight:600; }
.dsh-gp-changes-list { display:flex; flex-direction:column; gap:2px; max-height:120px; overflow-y:auto; }
.dsh-gp-changes-item { display:flex; align-items:center; gap:6px; padding:3px 6px; border-radius:5px;
  font-size:11px; color:var(--fg); cursor:pointer; min-width:0; }
.dsh-gp-changes-item:hover { background:var(--hover); }
.dsh-gp-changes-code { flex:none; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:10px;
  color:var(--current); width:24px; }
.dsh-gp-changes-file { flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.dsh-gp-changes-diff { border:1px solid var(--border); border-radius:6px; margin-top:4px; overflow:hidden; }
.dsh-gp-changes-diff .dsh-gp-changes-head { padding:4px 6px; background:var(--panel-bg); }
.dsh-gp-changes-pre { max-height:220px; overflow:auto; font-size:11px; line-height:1.5; padding:6px;
  white-space:pre; color:var(--fg); margin:0; }
.dsh-gp-changes-empty { padding:8px; font-size:11px; color:var(--muted); }
.dsh-gp-mini { padding:0 6px; font-size:11px; line-height:16px; }
.dsh-gp-flash { animation:dsh-gp-flashPulse 1.2s ease-in-out 2; }
@keyframes dsh-gp-flashPulse { 0%,100%{ color:var(--muted); } 50%{ color:var(--current); } }
.dsh-gp-changes-code.staged { color:var(--current); }
.dsh-gp-changes-code.untracked { color:var(--accent); }
/* 状态摘要 chips：staged/unstaged/untracked 一眼可辨 */
.dsh-gp-status-chips { display:flex; gap:4px; align-items:center; margin-left:auto; }
.dsh-gp-chip { font-size:10px; padding:1px 7px; border-radius:9px; border:1px solid var(--border); color:var(--muted); white-space:nowrap; }
.dsh-gp-chip.staged { color:var(--current); border-color:var(--current); }
.dsh-gp-chip.unstaged { color:var(--accent); border-color:var(--accent); }
.dsh-gp-chip.untracked { color:#e2a336; border-color:#e2a336; }
.dsh-gp-chip.clean { color:var(--current); border-color:var(--current); }
/* 变更分组标题 */
.dsh-gp-changes-group { margin-bottom:6px; }
.dsh-gp-changes-group .dsh-gp-changes-head { padding:3px 8px; background:var(--panel-bg); border-radius:4px; }
/* diff 行级着色 */
.dsh-gp-diff-add { background:rgba(63,185,80,0.14); color:var(--current); }
.dsh-gp-diff-del { background:rgba(248,81,73,0.12); color:var(--danger); }
.dsh-gp-diff-hunk { color:var(--accent); opacity:0.85; }
.dsh-gp-empty { padding:20px 10px; text-align:center; color:var(--muted); }
.dsh-gp-warn { flex:1; display:flex; align-items:center; justify-content:center;
  padding:24px; text-align:center; color:#9a6700; font-size:12px; line-height:1.7; }
[data-ds-dark-theme] .dsh-gp-warn { color:#d4a72c; }
.dsh-gp-detail { border-top:1px solid var(--border); padding:6px 10px; font-size:11px;
  background:var(--panel-bg); max-height:96px; overflow:auto; }
.dsh-gp-col-resize { position:absolute; top:0; height:28px; cursor:col-resize; touch-action:none; z-index:5; }
.dsh-gp-col-resize::after { content:''; position:absolute; left:2.5px; top:6px; bottom:6px;
  width:1px; background:var(--border); opacity:0.7; }
.dsh-gp-col-resize:hover::after, .dsh-gp-col-resize:active::after { background:var(--accent); opacity:1; }
.dsh-gp-repo-bar { display:flex; align-items:center; gap:6px; padding:6px 8px;
  border-bottom:1px solid var(--border); }
.dsh-gp-repo-label { flex:none; font-size:11px; color:var(--muted); white-space:nowrap; }
.dsh-gp-repo-select { flex:1; min-width:0; padding:3px 6px; font-size:12px; color:var(--fg);
  background:var(--bg); border:1px solid var(--border); border-radius:6px; outline:none; cursor:pointer; }
.dsh-gp-repo-select:focus { border-color:var(--accent); }
.dsh-gp-repo-select:disabled { opacity:0.6; cursor:default; }
.dsh-gp-notice { padding:5px 10px; font-size:11px; color:var(--muted);
  border-bottom:1px solid var(--border); line-height:1.5; }
`

let styleInjected = false
function ensureStyle(): void {
  if (styleInjected) return
  styleInjected = true
  const tag = document.createElement('style')
  tag.dataset.plugin = 'dsh-git-panel'
  tag.textContent = STYLE
  document.head.appendChild(tag)
}

/** GitLens 风格的分支行：双击激活，右键打开菜单。 */
const BranchRowView = memo(function BranchRowView(props: {
  row: BranchRow
  isRemote: boolean
  current?: string
  busy: boolean
  onActivate: (branch: string) => void
  onContextMenu: (event: React.MouseEvent, row: BranchRow, isRemote: boolean) => void
}): React.ReactElement {
  const { row, isRemote, current, busy, onActivate, onContextMenu } = props
  const t = useT()
  const isCurrent = !isRemote && row.name === current
  const badges = [
    !isRemote && row.ahead ? <span key="a" className="dsh-gp-badge ahead">↑{row.ahead}</span> : null,
    !isRemote && row.behind ? <span key="b" className="dsh-gp-badge behind">↓{row.behind}</span> : null,
    isCurrent ? <span key="c" className="dsh-gp-badge current">{t('badge.current')}</span> : null,
  ]
  return (
    <div
      className="dsh-gp-row"
      title={isRemote ? t('row.title.checkout') : isCurrent ? t('row.title.pull') : t('row.title.switch')}
      onDoubleClick={() => {
        if (busy) return
        onActivate(row.name)
      }}
      onContextMenu={(event) => {
        event.preventDefault()
        onContextMenu(event, row, isRemote)
      }}
    >
      <span className="name">{row.name}</span>
      {badges}
      <span className="meta">
        {row.date ? row.date.slice(5, 16).replace('T', ' ') : ''} {row.subject}
      </span>
    </div>
  )
})

/** 共享的图谱几何与文本度量（模块级：稳定的引用）。 */
const ROW_HEIGHT = 24
const LANE_WIDTH = 14
const NODE_RADIUS = 4
const PAD_LEFT = 10
const PAD_TOP = 10
const LANE_COLOR_COUNT = 12

/** 在视口上下额外渲染的行数，保证快速滚动时不闪烁。 */
const GRAPH_BUFFER_ROWS = 10

const laneColor = (lane: number): string => `var(--dsh-gp-lane-${lane % LANE_COLOR_COUNT})`

/** 文本的近似渲染宽度（CJK 字符约为 ASCII 字符的 2 倍）。 */
const labelWidth = (text: string): number =>
  [...text].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? 12 : 6.5), 0)

const fitByWidth = (text: string, maxWidth: number): string => {
  let w = 0
  for (let i = 0; i < text.length; i += 1) {
    w += text.charCodeAt(i) > 255 ? 12 : 6.5
    if (w > maxWidth) return `${text.slice(0, i)}…`
  }
  return text
}

/**
 * 图谱标签页的 SVG 主体，按其几何信息做 memo：点击某个节点只更新详情条，
 * 因此 300 个提交的 DOM 在点击时不会重建。被截断的文本按每列的宽度缓存，
 * 因此重渲染时不会逐字符重新遍历每个 subject。只渲染可见视口内（±一个缓冲
 * 区）的行；SVG 保持完整高度，这样滚动条始终正确。
 */
const GraphSvg = memo(function GraphSvg(props: {
  layout: LayoutCommit[]
  graph: GraphView
  textX: number
  commitWidth: number
  labelZone: number
  graphWidth: number
  height: number
  onSelect: (commit: LayoutCommit) => void
}): React.ReactElement {
  const { layout, graph, textX, commitWidth, labelZone, graphWidth, height, onSelect } = props
  const rootRef = useRef<SVGSVGElement>(null)  // 可见行的窗口；Infinity = "尚未测量"（渲染全部内容，
  // 直到 layout effect 测量出真实视口）。
  const [viewport, setViewport] = useState({ first: 0, last: Infinity })

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const scroller = root.closest<HTMLElement>('.dsh-gp-body')
    if (!scroller) return
    const measure = (): void => {
      const rect = root.getBoundingClientRect()
      const srect = scroller.getBoundingClientRect()
      // 用 SVG 自身的坐标空间表示的视口顶部/底部。
      // getBoundingClientRect 已经计入了滚动——这里再加 scrollTop 会让窗口
      // 随用户滚动向下漂移，使图谱下方变空白。
      const v0 = srect.top - rect.top
      const v1 = v0 + scroller.clientHeight
      const first = Math.max(0, Math.floor((v0 - PAD_TOP) / ROW_HEIGHT) - GRAPH_BUFFER_ROWS)
      const last = Math.min(layout.length - 1, Math.ceil((v1 - PAD_TOP) / ROW_HEIGHT) + GRAPH_BUFFER_ROWS)
      setViewport((prev) => (prev.first === first && prev.last === last ? prev : { first, last }))
    }
    measure()
    let raf = 0
    const onScroll = (): void => {
      if (raf !== 0) return
      raf = requestAnimationFrame(() => {
        raf = 0
        measure()
      })
    }
    scroller.addEventListener('scroll', onScroll, { passive: true })
    const ro = new ResizeObserver(onScroll)
    ro.observe(scroller)
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      ro.disconnect()
      if (raf !== 0) cancelAnimationFrame(raf)
    }
  }, [layout])

  const bySha = useMemo(() => {
    const map = new Map<string, LayoutCommit>()
    for (const c of layout) map.set(c.sha, c)
    return map
  }, [layout])

  const xOf = (lane: number): number => PAD_LEFT + lane * LANE_WIDTH
  const yOf = (row: number): number => PAD_TOP + row * ROW_HEIGHT

  const tipBranches = useMemo(
    () => Object.entries(graph.tips).filter(([, sha]) => bySha.has(sha)),
    [graph.tips, bySha],
  )
  // 每行一个标签：优先当前分支，然后按名称取第一个。指向同一提交的本地 +
  // 远程分支否则都会堆叠在同一个 y 处。
  const tipLabelByRow = useMemo(() => {
    const byRow = new Map<number, string>()
    const sorted = [...tipBranches].sort(([a], [b]) => {
      const aCur = a === graph.current ? 0 : 1
      const bCur = b === graph.current ? 0 : 1
      return aCur - bCur || a.localeCompare(b)
    })
    for (const [branch, sha] of sorted) {
      const commit = bySha.get(sha)
      if (!commit) continue
      const key = commit.row
      if (!byRow.has(key)) byRow.set(key, branch)
    }
    return byRow
  }, [tipBranches, bySha, graph.current])

  // 缓存截断结果：仅在列宽真正变化时重新计算。
  const subjects = useMemo(
    () => new Map(layout.map((c) => [c.sha, fitByWidth(c.subject, commitWidth - 2)])),
    [layout, commitWidth],
  )
  const tipTexts = useMemo(
    () => new Map([...tipLabelByRow.entries()].map(([row, b]) => [row, fitByWidth(b, labelZone - 6)])),
    [tipLabelByRow, labelZone],
  )

  const isTipCommit = (commit: LayoutCommit): boolean =>
    tipBranches.some(([, sha]) => sha === commit.sha)
  const nodeFill = (commit: LayoutCommit): string => {
    const isCurrentTip = tipBranches.some(([branch, sha]) => sha === commit.sha && branch === graph.current)
    return isCurrentTip ? 'var(--current)' : laneColor(commit.lane)
  }

  const last = Math.min(viewport.last, layout.length - 1)
  const inWindow = (row: number): boolean => row >= viewport.first && row <= last

  const edges: React.ReactElement[] = []
  const nodes: React.ReactElement[] = []
  layout.forEach((commit) => {
    const parents = commit.parents
      .map((parentSha) => bySha.get(parentSha))
      .filter((parent): parent is LayoutCommit => parent !== undefined)
    // 当任一端位于窗口内时就绘制边，这样跨越视口顶部/底部边缘的连线保持连续。
    const drawEdges = inWindow(commit.row) || parents.some((parent) => inWindow(parent.row))
    if (!drawEdges) return
    const x = xOf(commit.lane)
    const y = yOf(commit.row)
    const color = laneColor(commit.lane)
    parents.forEach((parent) => {
      const px = xOf(parent.lane)
      const py = yOf(parent.row)
      if (parent.lane === commit.lane) {
        edges.push(
          <line key={`e-${commit.sha}-${parent.sha}`} x1={x} y1={y} x2={px} y2={py}
            stroke={color} strokeWidth="1.2" opacity="0.85" />,
        )
      } else {
        // GitLens 风格的绕行路径：从子提交 VERTICALLY 离开，在水平方向中途
        // 横扫，再 VERTICALLY 进入父提交。控制点与端点垂直对齐，因此两个
        // 切线都是垂直的。
        const dy = Math.min(12, (py - y) / 2)
        const d = `M ${x} ${y} C ${x} ${y + dy}, ${px} ${py - dy}, ${px} ${py}`
        edges.push(
          <path key={`e-${commit.sha}-${parent.sha}`} d={d} fill="none"
            stroke={color} strokeWidth="1.2" opacity="0.85" />,
        )
      }
    })
    if (!inWindow(commit.row)) return
    nodes.push(
      <g key={`n-${commit.sha}`} onClick={() => onSelect(commit)}>
        <circle cx={x} cy={y} r={NODE_RADIUS + 2} fill="transparent" />
        <circle
          cx={x} cy={y} r={NODE_RADIUS}
          fill={nodeFill(commit)}
          stroke={isTipCommit(commit) ? 'var(--bg)' : 'none'}
          strokeWidth={isTipCommit(commit) ? 1.5 : 0}
        />
        <text x={textX} y={y + 3.5} fontSize="12" fill="var(--fg)" style={{ pointerEvents: 'none' }}>
          {subjects.get(commit.sha) ?? commit.subject}
        </text>
      </g>,
    )
  })

  return (
    <svg ref={rootRef} width={graphWidth} height={height} style={{ display: 'block', cursor: 'default' }}>
      {edges}
      {nodes}
      {[...tipLabelByRow.entries()]
        .filter(([row]) => inWindow(row))
        .map(([row, branch]) => {
          const isCurrent = branch === graph.current
          return (
            <text
              key={`tip-${row}`}
              x={graphWidth - 4}
              y={yOf(row) + 4}
              fontSize="11"
              textAnchor="end"
              fontWeight={isCurrent ? 700 : 400}
              fill={isCurrent ? 'var(--current)' : 'var(--muted)'}
            >
              {tipTexts.get(row) ?? branch}
            </text>
          )
        })}
    </svg>
  )
})

/** 提交图谱标签页（memoized：其 props 只在加载/缩放时变化）。 */
const GraphViewComponent = memo(function GraphViewComponent(props: { graph: GraphView; width: number; onCherryPick?: (sha: string) => void; onRevert?: (sha: string) => void }): React.ReactElement {
  const { graph, width, onCherryPick, onRevert } = props
  const t = useT()
  const [selected, setSelected] = useState<LayoutCommit | null>(null)
  const layout = useMemo(() => layoutGraph(graph.commits), [graph])
  const onSelect = useCallback((commit: LayoutCommit) => setSelected(commit), [])

  const lanes = Math.max(1, ...layout.map((c) => c.lane + 1))
  // 固定 lane 区域的右边缘；提交列在其后开始（见下方 gapOverride 中用户可调
  // 的间隔）。
  const laneRight = PAD_LEFT + lanes * LANE_WIDTH
  const height = PAD_TOP + layout.length * ROW_HEIGHT + 12

  // 三个彼此独立缩放的列：lane（固定宽度）、提交 subject、分支标签。提交列
  // 与分支列各有自己的整列高可拖拽分隔线，因此缩放其一不会影响另一个。
  // 宽度写入 localStorage；0 表示"按最宽的文本自动调整大小"。
  const readSaved = (key: string): number => {
    try {
      const saved = Number(localStorage.getItem(key))
      return Number.isFinite(saved) && saved >= 40 ? saved : 0
    } catch {
      return 0
    }
  }
  const [commitOverride, setCommitOverride] = useState<number>(() => readSaved('dsh-gp-graph-col-commit'))
  const commitRef = useRef(commitOverride)
  useEffect(() => {
    commitRef.current = commitOverride
  }, [commitOverride])

  // 用户在 lane 区域与提交列之间可调的间隔：左侧的标题分隔线会移动提交列的
  // 左边缘，因此它的宽度改变而右边缘保持不变。默认 14px。
  const [gapOverride, setGapOverride] = useState<number>(() => readSaved('dsh-gp-graph-col-gap'))
  const gapRef = useRef(gapOverride)
  useEffect(() => {
    gapRef.current = gapOverride
  }, [gapOverride])
  const gap = gapOverride > 0 ? gapOverride : 14
  const textX = laneRight + gap

  // 分支列有固定且较宽的宽度（不可缩放）；只有提交列是用户可调的。图谱会随
  // 提交列 GROW——加宽它会让整个图谱变宽，面板随之水平滚动，因此分支列保持
  // 自己的宽度。
  const BRANCH_COL_WIDTH = 240
  const maxSubjectWidth = Math.max(0, ...layout.map((c) => labelWidth(c.subject)))
  const autoCommit = Math.max(60, maxSubjectWidth + 16)
  const commitWidth = commitOverride > 0 ? commitOverride : autoCommit
  const labelZone = BRANCH_COL_WIDTH
  const commitRight = textX + commitWidth
  const graphWidth = Math.max(width - 16, commitRight + labelZone + 8)
  const labelLeft = graphWidth - labelZone

  const startResize = (
    key: string,
    valueRef: React.MutableRefObject<number>,
    set: (v: number) => void,
    start: number,
    min: number,
    max: number,
  ): ((event: React.PointerEvent) => void) => (event) => {
    event.preventDefault()
    event.stopPropagation()
    const startClientX = event.clientX
    const onMove = (ev: PointerEvent): void => {
      set(Math.min(max, Math.max(min, start + (ev.clientX - startClientX))))
    }
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      try {
        localStorage.setItem(key, String(valueRef.current))
      } catch {
        /* 存储不可用——保留内存中的值 */
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }
  const resetResize = (key: string, set: (v: number) => void): (() => void) => () => {
    set(0)
    try {
      localStorage.removeItem(key)
    } catch {
      /* 忽略 */
    }
  }
  // 拖拽标题栏分隔线只会移动提交列；分支列是固定的。上限很宽松：多余的宽度
  // 只是让图谱水平滚动而已。
  const startCommitResize = startResize('dsh-gp-graph-col-commit', commitRef, setCommitOverride, commitWidth, 60, 900)
  // 左侧分隔线移动提交列的 LEFT 边缘：它的宽度变化而右边缘固定。
  const startLeftResize = (event: React.PointerEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    const startClientX = event.clientX
    const startCommitRight = commitRight
    const startGap = gap
    const onMove = (ev: PointerEvent): void => {
      const maxGap = Math.max(4, startCommitRight - laneRight - 60)
      const minGap = Math.max(4, startCommitRight - laneRight - 900)
      const next = Math.min(maxGap, Math.max(minGap, startGap + (ev.clientX - startClientX)))
      setGapOverride(next)
      setCommitOverride(startCommitRight - (laneRight + next))
    }
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      try {
        localStorage.setItem('dsh-gp-graph-col-gap', String(gapRef.current))
        localStorage.setItem('dsh-gp-graph-col-commit', String(commitRef.current))
      } catch {
        /* 存储不可用——保留内存中的值 */
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <div style={{ padding: '0 8px', position: 'relative', width: 'max-content' }}>
      {/* 三列表头，标题在各列起点从左到右排布。两条可拖拽分隔线夹着提交列：
          左侧的移动它的左边缘，右侧的移动它的右边缘。 */}
      <div
        style={{
          position: 'relative',
          width: graphWidth,
          height: 28,
          fontSize: 13,
          color: 'var(--muted)',
          userSelect: 'none',
        }}
      >
        <span style={{ position: 'absolute', left: PAD_LEFT, top: 8, fontWeight: 600 }}>{t('graph.col.lanes')}</span>
        {lanes >= 2 ? (
          <div
            className="dsh-gp-col-resize"
            title={t('graph.col.resize')}
            onPointerDown={startLeftResize}
            onDoubleClick={resetResize('dsh-gp-graph-col-gap', setGapOverride)}
            style={{ left: textX - 10, width: 6 }}
          />
        ) : null}
        <span style={{ position: 'absolute', left: textX, top: 8, fontWeight: 600 }}>{t('graph.col.commit')}</span>
        <div
          className="dsh-gp-col-resize"
          title={t('graph.col.resize')}
          onPointerDown={startCommitResize}
          onDoubleClick={resetResize('dsh-gp-graph-col-commit', setCommitOverride)}
          style={{ left: commitRight - 3, width: 6 }}
        />
        <span style={{ position: 'absolute', left: labelLeft, top: 8, fontWeight: 600 }}>{t('graph.col.branch')}</span>
      </div>
      <GraphSvg
        layout={layout}
        graph={graph}
        textX={textX}
        commitWidth={commitWidth}
        labelZone={labelZone}
        graphWidth={graphWidth}
        height={height}
        onSelect={onSelect}
      />
      {selected ? (
        <div className="dsh-gp-detail">
          <div><b>{selected.subject}</b></div>
          <div>{selected.sha} · {selected.author} · {selected.date}</div>
          {onCherryPick !== undefined || onRevert !== undefined ? (
            <div className="dsh-gp-detail-actions">
              {onCherryPick !== undefined ? (
                <button type="button" className="dsh-gp-btn" onClick={() => onCherryPick(selected.sha)}>{t('op.cherryPick')}</button>
              ) : null}
              {onRevert !== undefined ? (
                <button type="button" className="dsh-gp-btn" onClick={() => onRevert(selected.sha)}>{t('op.revert')}</button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
})

/** 完整的面板。 */
export function GitPanel(props: { sessionPath: string; api: GitPanelApi }): React.ReactElement {
  const { sessionPath, api } = props
  const t = useT()
  // 已注册 workspace 中的 git 仓库（下拉数据源；null = 尚未加载完成）。
  const [workspaces, setWorkspaces] = useState<WorkspaceEntry[] | null>(null)
  // 用户从下拉中做出的明确选择；explicit 为 false 时跟随可用的 sessionPath。
  const [selected, setSelected] = useState('')
  const [explicit, setExplicit] = useState(false)
  const [tab, setTab] = useState<'branches' | 'graph'>('branches')
  const [branches, setBranches] = useState<BranchesView | null>(null)
  const [graph, setGraph] = useState<GraphView | null>(null)
  const [loading, setLoading] = useState(false)
  // 对进行中的加载做单调递增保护（见 load()）。
  const loadSeq = useRef(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null)
  const [width, setWidth] = useState(300)
  // 右键上下文菜单。
  const [menu, setMenu] = useState<{
    x: number
    y: number
    row: BranchRow
    isRemote: boolean
    isCurrent: boolean
  } | null>(null)
  const [menuMode, setMenuMode] = useState<'main' | 'rename' | 'confirm-delete'>('main')
  const [renameValue, setRenameValue] = useState('')
  // 写操作：提交信息、变更状态、暂存列表。
  const [commitMsg, setCommitMsg] = useState('')
  const [statusText, setStatusText] = useState('')
  const [stashText, setStashText] = useState('')
  // 变更文件列表 + 选中的文件 diff。
  const [changes, setChanges] = useState<Array<{ code: string; file: string }>>([])
  const [diffState, setDiffState] = useState<{ file: string; content: string; busy: boolean } | null>(null)

  ensureStyle()

  // 生效路径：明确选择优先；否则回退到当前会话 cwd（必须是已注册 git 仓库，
  // 即出现在下拉列表中），再否则取第一个可用 git workspace；两者都无 → ''。
  const path = useMemo<string>(() => {
    if (explicit && selected !== '') return selected
    if (workspaces === null || workspaces.length === 0) return ''
    const match = workspaces.find((w) => w.path === sessionPath)
    return match !== undefined ? match.path : workspaces[0].path
  }, [explicit, selected, workspaces, sessionPath])

  // 挂载时拉取一次仓库列表；失败按空列表处理（面板会提示没有可用仓库）。
  useEffect(() => {
    let alive = true
    void api.workspaces().then((result) => {
      if (!alive) return
      if (result.ok) {
        setWorkspaces(result.value)
      } else {
        console.error('dsh-git-panel: failed to load workspace repos', result.error)
        setWorkspaces([])
      }
    })
    return () => {
      alive = false
    }
  }, [api])

  const selectRepo = useCallback((next: string): void => {
    if (next === '') {
      // 回到自动：跟随当前会话 cwd（若可用），否则用第一个可用仓库。
      setExplicit(false)
      setSelected('')
    } else {
      setSelected(next)
      setExplicit(true)
    }
  }, [])

  const load = useCallback(async () => {
    if (!path) return
    // 会话切换：在加载新路径前丢弃上一个仓库的数据，这样一次失败的加载永不
    // 会在屏幕上留下过期的分支。序列号保护会丢弃在新路径再次改变之后才返回的
    // 响应（来自旧会话的在途请求绝不能落地）。
    const seq = ++loadSeq.current
    setLoading(true)
    setBranches(null)
    setGraph(null)
    setMessage(null)
    const [b, g] = await Promise.all([api.branches(path), api.graph(path)])
    if (seq !== loadSeq.current) return
    if (b.ok) setBranches(b.value)
    if (g.ok) setGraph(g.value)
    if (!b.ok) setMessage({ text: b.error.message, kind: 'err' })
    else if (!g.ok) setMessage({ text: g.error.message, kind: 'err' })
    setLoading(false)
  }, [path, api])

  useEffect(() => {
    void load()
  }, [load])

  // ---- 写操作（commit / push / stash） ----
  const refreshStatus = useCallback(async (): Promise<void> => {
    if (!path) return
    const result = await api.status(path)
    const output = result.ok ? result.value.output : ''
    setStatusText(output)
    // 解析 porcelain 行：状态码 + 路径。
    const list: Array<{ code: string; file: string }> = []
    for (const line of output.split('\n')) {
      const m = line.match(/^(\S+)\s+(.+)$/)
      if (m !== null) list.push({ code: m[1], file: m[2] })
    }
    setChanges(list)
  }, [path, api])

  /** porcelain 行按双字母码分为三组（VS Code 风格），供渲染使用。 */
  const groups = useMemo(() => {
    const staged: Array<{ code: string; file: string }> = []
    const unstaged: Array<{ code: string; file: string }> = []
    const untracked: Array<{ code: string; file: string }> = []
    for (const c of changes) {
      if (c.code === '??') { untracked.push(c); continue }
      const s = c.code[0] ?? ' '
      const u = c.code[1] ?? ' '
      if (s !== ' ') staged.push(c)
      if (u !== ' ') unstaged.push(c)
    }
    return { staged, unstaged, untracked }
  }, [changes])

  /** 加载某文件的 diff。 */
  const loadDiff = useCallback(async (file: string): Promise<void> => {
    if (!path) return
    setDiffState({ file, content: '', busy: true })
    const result = await api.diffFile(path, file)
    setDiffState({ file, content: result.ok ? result.value.output : result.error?.message ?? '', busy: false })
  }, [path, api])

  /** porcelain 双字母状态码解析：code[0]=staged 位，code[1]=unstaged 位。 */
  const classifyCode = useCallback((code: string): { staged: boolean; unstaged: boolean; untracked: boolean } => {
    // "??"= untracked；" M"/"M "=单侧；"MM"=双侧；"R"/"A" 等单字母(short)视为 staged-only。
    if (code === '??') return { staged: false, unstaged: true, untracked: true }
    const s = code[0] === ' ' || code[0] === undefined ? '' : code[0]
    const u = code[1] === ' ' || code[1] === undefined ? '' : code[1]
    return { staged: s !== '' && s !== '?', unstaged: u !== '' && u !== '?', untracked: false }
  }, [])

  /** 暂存 / 取消暂存单个文件，成功后刷新状态。 */
  const runStage = useCallback(async (action: 'stage' | 'unstage', file: string): Promise<void> => {
    if (!path || busy) return
    setBusy(true)
    setMessage(null)
    const result = action === 'stage' ? await api.stageFile(path, file) : await api.unstageFile(path, file)
    setBusy(false)
    if (result.ok) {
      setMessage({ text: result.value.output || (action === 'stage' ? 'staged' : 'unstaged'), kind: 'ok' })
      void refreshStatus()
    } else {
      setMessage({ text: result.error.message, kind: 'err' })
    }
  }, [path, api, busy, refreshStatus])

  /** 显式暂存全部（git add -A）——不再隐式执行。 */
  const runStageAll = useCallback(async (): Promise<void> => {
    if (!path || busy) return
    setBusy(true)
    setMessage(null)
    const result = await api.stageAll(path)
    setBusy(false)
    if (result.ok) {
      setMessage({ text: result.value.output || 'staged all', kind: 'ok' })
      void refreshStatus()
    } else {
      setMessage({ text: result.error.message, kind: 'err' })
    }
  }, [path, api, busy, refreshStatus])

  useEffect(() => {
    void refreshStatus()
  }, [refreshStatus])

  // ---- 实时监控：轮询工作区状态（3s）。轻量（单次 porcelain），面板开着时
  // 才跑；写操作进行中跳过，避免和正在执行的 git 打架。
  const prevChangeCount = useRef(0)
  const [flashChange, setFlashChange] = useState(false)
  const flashTimer = useRef(0)
  const pollStartedAt = useRef(0)
  useEffect(() => {
    if (!path) return
    const id = window.setInterval(() => {
      if (busy) return
      void refreshStatus().then(() => {
        // 变更集合与上次不同 → 短暂高亮计数徽标，让"正在被修改"一目了然。
        if (changesRef.current.length !== prevChangeCount.current) {
          prevChangeCount.current = changesRef.current.length
          setFlashChange(true)
          window.clearTimeout(flashTimer.current)
          flashTimer.current = window.setTimeout(() => setFlashChange(false), 2500)
        }
      })
    }, 3000)
    return () => {
      window.clearInterval(id)
      window.clearTimeout(flashTimer.current)
    }
  }, [path, busy, refreshStatus])

  // refreshStatus 的最新结果存到一个 ref 里，供轮询回调读取（闭包内不重跑）。
  const changesRef = useRef<Array<{ code: string; file: string }>>([])
  useEffect(() => { changesRef.current = changes }, [changes])

  // diff 打开时：轮询中若该文件仍在变更列表里，自动重新拉取 diff（3s 节流），
  // 让"正在写的文件"的差异实时跟上。
  const lastDiffRefresh = useRef(0)
  useEffect(() => {
    if (!diffState || diffState.busy || diffState.file === '') return
    const file = diffState.file
    const id = window.setInterval(() => {
      const stillChanged = changesRef.current.some((c) => c.file === file)
      if (!stillChanged) return
      const now = Date.now()
      if (now - lastDiffRefresh.current < 3000) return
      lastDiffRefresh.current = now
      void loadDiff(file)
    }, 3000)
    return () => window.clearInterval(id)
  }, [diffState, loadDiff])

  const runWrite = useCallback(async (action: 'commit' | 'push' | 'stash-push' | 'stash-pop', extra?: string): Promise<void> => {
    if (!path || busy) return
    setBusy(true)
    setMessage(null)
    let result: { ok: boolean; output?: string; error?: { code: string; message: string } }
    try {
      if (action === 'commit') {
        result = await api.commit(path, extra ?? commitMsg)
      } else if (action === 'push') {
        result = await api.push(path)
      } else if (action === 'stash-push') {
        result = await api.stashPush(path, extra)
      } else {
        result = await api.stashPop(path)
      }
    } catch (error) {
      result = { ok: false, error: { code: 'internal', message: error instanceof Error ? error.message : String(error) } }
    }
    setBusy(false)
    if (result.ok) {
      setMessage({ text: result.output ?? t('op.ok'), kind: 'ok' })
      if (action === 'commit' || action === 'stash-pop') setCommitMsg('')
      void refreshStatus()
      void load()
    } else {
      setMessage({ text: result.error?.message ?? t('op.failed'), kind: 'err' })
    }
  }, [path, api, busy, commitMsg, t, refreshStatus, load])

  // 输入 dock 的 chip 会在一次成功的分支切换后派发这个事件。
  useEffect(() => {
    const onSwitched = (): void => {
      void load()
    }
    window.addEventListener('dsh-git-panel:switched', onSwitched)
    return () => window.removeEventListener('dsh-git-panel:switched', onSwitched)
  }, [load])

  useEffect(() => {
    const measure = (): void => setWidth(Math.max(240, (document.querySelector('[data-git-panel-col]')?.clientWidth ?? 300) - 16))
    measure()
    const observer = new ResizeObserver(measure)
    const col = document.querySelector('[data-git-panel-col]')
    if (col) observer.observe(col)
    return () => observer.disconnect()
  }, [])

  const runOp = useCallback(async (label: string, op: () => Promise<Envelope<OpResult>>): Promise<void> => {
    setBusy(true)
    setMessage(null)
    const result = await op()
    if (result.ok) {
      setMessage({ text: result.value.output || t('op.done', { label }), kind: 'ok' })
      await load()
    } else {
      setMessage({ text: result.error.message, kind: 'err' })
    }
    setBusy(false)
  }, [load])

  const repoName = branches?.repo ?? ''

  // ---- 上下文菜单操作 ----
  // 稳定的引用，使被 memo 化的 BranchRowView 不会因无关状态变化（message、
  // menu、tab…）而重渲染。
  const openMenu = useCallback((event: React.MouseEvent, row: BranchRow, isRemote: boolean): void => {
    setMenu({
      x: Math.min(event.clientX, window.innerWidth - 190),
      y: Math.min(event.clientY, window.innerHeight - 180),
      row,
      isRemote,
      isCurrent: !isRemote && row.name === branches?.current,
    })
    setMenuMode('main')
    setRenameValue(row.name)
  }, [branches?.current])

  const activateLocal = useCallback((branch: string): void => {
    if (branch === branches?.current) {
      void runOp(t('op.pull'), () => api.pull(path))
    } else {
      void runOp(t('op.switch'), () => api.switchBranch(path, branch))
    }
  }, [branches?.current, runOp, api, path])

  const activateRemote = useCallback((branch: string): void => {
    void runOp(t('op.checkout'), () => api.switchBranch(path, branch))
  }, [runOp, api, path])

  const closeMenu = (): void => setMenu(null)

  const confirmRename = async (): Promise<void> => {
    if (!menu) return
    const name = renameValue.trim()
    if (name === '' || name === menu.row.name) {
      closeMenu()
      return
    }
    // 对 git 引用名做基本合理性检查：不允许空格或 git 禁止的字符。
    if (!/^[^\s~^:?*[\\]+$/.test(name) || name.startsWith('-')) {
      setMessage({ text: t('error.invalidName', { name }), kind: 'err' })
      return
    }
    const current = menu.row.name
    closeMenu()
    await runOp(t('op.rename'), () => api.renameBranch(path, current, name))
  }

  const confirmDelete = async (): Promise<void> => {
    if (!menu) return
    const { row, isRemote } = menu
    closeMenu()
    if (isRemote) {
      await runOp(t('op.deleteRemote'), () => api.deleteRemoteBranch(path, row.name))
    } else {
      await runOp(t('op.delete'), () => api.deleteBranch(path, row.name))
    }
  }

  const mergeInto = async (): Promise<void> => {
    if (!menu) return
    const branch = menu.row.name
    closeMenu()
    await runOp(t('op.merge', { branch }), () => api.mergeBranch(path, branch))
  }

  const header = (
    <div className="dsh-gp-head">
      <span>{t('panel.title')}</span>
      <span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: 11 }}>{repoName}</span>
      {branches?.current ? <span className="dsh-gp-badge current" title={t('badge.current')}>{branches.current}</span> : null}
      <span className="spacer" />
      <button className="dsh-gp-btn" disabled={loading || busy} onClick={() => void load()} title={t('op.refresh')}>
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor"
          strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 1.5v3h-3" />
        </svg>
      </button>
    </div>
  )

  // 仓库选择器：已注册 workspace 中的 git 仓库。value 绑定生效路径，便于在
  // 空状态（无 cwd / cwd 不是仓库 / 未选择）下也能切换仓库。
  const repoBar = (
    <div className="dsh-gp-repo-bar">
      <span className="dsh-gp-repo-label">{t('panel.select.label')}</span>
      <select
        id="dsh-gp-repo-select"
        className="dsh-gp-repo-select"
        value={path}
        disabled={workspaces === null}
        onChange={(event) => selectRepo(event.target.value)}
      >
        {workspaces === null ? (
          <option value="">{t('loading')}</option>
        ) : workspaces.length === 0 ? (
          <option value="">{t('panel.select.empty')}</option>
        ) : (
          <>
            <option value="">{t('panel.select.auto')}</option>
            {workspaces.map((w) => (
              <option key={w.path} value={w.path} title={w.path}>{w.title}</option>
            ))}
          </>
        )}
      </select>
    </div>
  )

  // 没有可用路径时给出提示而不是空白：仓库列表还没加载完 → 「加载中」；
  // 没有已注册的 git 仓库 → 「未发现」；否则 → 「当前目录不是 git 仓库」。
  if (!path) {
    return (
      <div className="dsh-gp">
        {header}
        {repoBar}
        {workspaces === null ? (
          <div className="dsh-gp-empty">{t('loading')}</div>
        ) : workspaces.length === 0 ? (
          <div className="dsh-gp-warn">{t('panel.noRepos')}</div>
        ) : (
          <div className="dsh-gp-warn">{t('panel.notRepo')}</div>
        )}
      </div>
    )
  }

  // 会话 cwd 存在但不在可用仓库列表里（不是 git 仓库 / 未注册）：在面板上方
  // 提示用户去下拉里选，面板本体仍展示回退选中的仓库。
  const cwdNotRepo = sessionPath !== '' && workspaces !== null
    && !workspaces.some((w) => w.path === sessionPath)

  return (
    <div className="dsh-gp">
      {header}
      {repoBar}
      {cwdNotRepo ? <div className="dsh-gp-notice">{t('panel.notRepo')}</div> : null}
      <div className="dsh-gp-tabs">
        <div className={`dsh-gp-tab${tab === 'branches' ? ' active' : ''}`} onClick={() => setTab('branches')}>{t('tab.branches')}</div>
        <div className={`dsh-gp-tab${tab === 'graph' ? ' active' : ''}`} onClick={() => setTab('graph')}>{t('tab.graph')}</div>
      </div>
      <div className="dsh-gp-write">
        <div className="dsh-gp-write-row">
          <input className="dsh-gp-input" value={commitMsg} placeholder={t('write.commit.placeholder')}
            onChange={(event) => setCommitMsg(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && commitMsg.trim() !== '') void runWrite('commit')
            }} />
          <button className="dsh-gp-btn" disabled={busy || commitMsg.trim() === ''}
            onClick={() => void runWrite('commit')}>{t('write.commit')}</button>
          <button className="dsh-gp-btn" disabled={busy}
            onClick={() => void runWrite('push')}>{t('write.push')}</button>
        </div>
        <div className="dsh-gp-write-row">
          <button className="dsh-gp-btn" disabled={busy} onClick={() => void runStageAll()}
            title={t('write.stageAll.title')}>{t('write.stageAll')}</button>
          <button className="dsh-gp-btn" disabled={busy}
            onClick={() => void runWrite('stash-push')}>{t('write.stash')}</button>
          <button className="dsh-gp-btn" disabled={busy}
            onClick={() => void runWrite('stash-pop')}>{t('write.stashPop')}</button>
          <span style={{ marginLeft: 'auto' }} />
          <span className={`dsh-gp-status-chips${flashChange ? ' dsh-gp-flash' : ''}`} title={statusText}>
            {groups.staged.length > 0 ? <span className="dsh-gp-chip staged">{t('changes.group.staged')} {groups.staged.length}</span> : null}
            {groups.unstaged.length > 0 ? <span className="dsh-gp-chip unstaged">{t('changes.group.unstaged')} {groups.unstaged.length}</span> : null}
            {groups.untracked.length > 0 ? <span className="dsh-gp-chip untracked">{t('changes.group.untracked')} {groups.untracked.length}</span> : null}
            {changes.length === 0 ? <span className="dsh-gp-chip clean">{t('changes.clean')}</span> : null}
          </span>
        </div>
        {stashText !== '' ? <div className="dsh-gp-write-stash">{stashText}</div> : null}
        {changes.length > 0 ? (
          <div className="dsh-gp-changes">
            {([
              ['staged', groups.staged],
              ['unstaged', groups.unstaged],
              ['untracked', groups.untracked],
            ] as const).map(([kind, items]) => {
              if (items.length === 0) return null
              return (
                <div key={kind} className="dsh-gp-changes-group">
                  <div className={`dsh-gp-changes-head${flashChange ? ' dsh-gp-flash' : ''}`}>
                    {t(`changes.group.${kind}`)} ({items.length})
                  </div>
                  <div className="dsh-gp-changes-list">
                    {items.map((c) => (
                      <div key={`${c.code}:${c.file}`} className="dsh-gp-changes-item">
                        <span
                          className={`dsh-gp-changes-code ${kind === 'staged' ? ' staged' : ''} ${kind === 'untracked' ? ' untracked' : ''}`}
                          title={c.code}>
                          {c.code.trim() || c.code}
                        </span>
                        <span className="dsh-gp-changes-file"
                          onClick={() => void loadDiff(c.file)}
                          title={t('changes.openDiff')}>
                          {c.file}
                        </span>
                        <span style={{ marginLeft: 'auto' }}>
                          {kind === 'staged' ? (
                            <button type="button" className="dsh-gp-btn dsh-gp-mini"
                              onClick={() => void runStage('unstage', c.file)}
                              title={t('changes.unstage')}>−</button>
                          ) : (
                            <button type="button" className="dsh-gp-btn dsh-gp-mini"
                              onClick={() => void runStage('stage', c.file)}
                              title={t('changes.stage')}>+</button>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
            {diffState !== null ? (
              <div className="dsh-gp-changes-diff">
                <div className="dsh-gp-changes-head">
                  <span>{t('changes.diff')}: {diffState.file}</span>
                  <button type="button" className="dsh-gp-btn"
                    onClick={() => setDiffState(null)} style={{ marginLeft: 'auto', fontSize: 11, padding: '0 6px' }}>
                    ✕
                  </button>
                </div>
                {diffState.busy ? (
                  <div className="dsh-gp-changes-empty">…</div>
                ) : diffState.content === '' ? (
                  <div className="dsh-gp-changes-empty">{t('changes.empty')}</div>
                ) : (
                  <pre className="dsh-gp-changes-pre">
                    {diffState.content.slice(0, 20000).split('\n').map((line, i) => (
                      <div key={i} className={
                        line.startsWith('+') && !line.startsWith('+++') ? ' dsh-gp-diff-add'
                        : line.startsWith('-') && !line.startsWith('---') ? ' dsh-gp-diff-del'
                        : line.startsWith('@@') ? ' dsh-gp-diff-hunk'
                        : ''
                      }>{line || ' '}</div>
                    ))}
                  </pre>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="dsh-gp-body">
        {loading && !branches && !graph ? <div className="dsh-gp-empty">{t('loading')}</div> : null}
        {!loading && message && !branches && !graph ? (
          <div className="dsh-gp-warn">{message.text}</div>
        ) : null}
        {message && (branches || graph) ? <div className={`dsh-gp-msg ${message.kind}`}>{message.text}</div> : null}

        {tab === 'branches' && branches ? (
          <>
            <div className="dsh-gp-section">{t('section.local')}</div>
            {branches.local.length === 0 ? <div className="dsh-gp-empty">{t('empty.local')}</div> : null}
            {branches.local.map((row) => (
              <BranchRowView
                key={row.name}
                row={row}
                isRemote={false}
                current={branches.current}
                busy={busy}
                onActivate={activateLocal}
                onContextMenu={openMenu}
              />
            ))}
            <div className="dsh-gp-section">{t('section.remote')}</div>
            {branches.remote.length === 0 ? <div className="dsh-gp-empty">{t('empty.remote')}</div> : null}
            {branches.remote.map((row) => (
              <BranchRowView
                key={row.name}
                row={row}
                isRemote
                current={branches.current}
                busy={busy}
                onActivate={activateRemote}
                onContextMenu={openMenu}
              />
            ))}
            <div style={{ padding: 8 }}>
              <button className="dsh-gp-btn" disabled={busy} onClick={() => void runOp(t('fetch.all'), () => api.fetchAll(path))}>
                {t('fetch.all')}
              </button>
            </div>
          </>
        ) : null}

        {tab === 'graph' && graph ? (
          <GraphViewComponent
            graph={graph}
            width={width}
            onCherryPick={(sha) => void runOp(t('op.cherryPick'), () => api.cherryPick(path, sha))}
            onRevert={(sha) => void runOp(t('op.revert'), () => api.revertCommit(path, sha))}
          />
        ) : null}
      </div>

      {menu ? (
        <>
          <div className="dsh-gp-menu-backdrop" onClick={closeMenu}
            onContextMenu={(event) => { event.preventDefault(); closeMenu() }} />
          <div className="dsh-gp-menu" style={{ left: menu.x, top: menu.y }}>
            {menuMode === 'rename' ? (
              <>
                <div className="dsh-gp-menu-title">{t('menu.title.rename', { name: menu.row.name })}</div>
                <input
                  className="dsh-gp-menu-input"
                  value={renameValue}
                  autoFocus
                  onChange={(event) => setRenameValue(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void confirmRename()
                    if (event.key === 'Escape') setMenuMode('main')
                  }}
                />
                <div className="dsh-gp-menu-actions">
                  <button className="dsh-gp-btn" onClick={() => void confirmRename()}>{t('menu.confirm')}</button>
                  <button className="dsh-gp-btn" onClick={() => setMenuMode('main')}>{t('menu.cancel')}</button>
                </div>
              </>
            ) : menuMode === 'confirm-delete' ? (
              <>
                <div className="dsh-gp-menu-title">
                  {menu.isRemote
                    ? t('menu.title.deleteRemote', { name: menu.row.name })
                    : t('menu.title.delete', { name: menu.row.name })}
                </div>
                <div className="dsh-gp-menu-actions">
                  <button className="dsh-gp-btn" style={{ color: 'var(--danger)' }}
                    onClick={() => void confirmDelete()}>{t('menu.delete')}</button>
                  <button className="dsh-gp-btn" onClick={() => setMenuMode('main')}>{t('menu.cancel')}</button>
                </div>
              </>
            ) : (
              <>
                <div className="dsh-gp-menu-item" onClick={() => setMenuMode('rename')}>{t('menu.rename')}</div>
                {!menu.isCurrent && !menu.isRemote ? (
                  <div className="dsh-gp-menu-item danger" onClick={() => setMenuMode('confirm-delete')}>{t('menu.delete')}</div>
                ) : null}
                {menu.isRemote ? (
                  <div className="dsh-gp-menu-item danger" onClick={() => setMenuMode('confirm-delete')}>{t('menu.deleteRemote')}</div>
                ) : null}
                {!menu.isCurrent ? (
                  <div className="dsh-gp-menu-item" onClick={() => void mergeInto()}>{t('menu.merge')}</div>
                ) : null}
              </>
            )}
          </div>
        </>
      ) : null}
    </div>
  )
}
