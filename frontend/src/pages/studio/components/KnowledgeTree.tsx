import React, { useId, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

/**
 * 知识树只认这个最小结构 —— 不依赖笔记模块的类型。
 * 接真实数据时，把后端返回的节点映射成 TreeNode 传进来即可。
 */
export interface TreeNode {
  id: string;
  title: string;
  /** null = 顶层 */
  parentId: string | null;
  updatedAt: string;
}

/**
 * 知识树（首页 · 现代卡片思维导图风格）。
 *
 * 交互与动画逻辑：
 * - 中心「知识库」主徽章：悬停半展开预览一级分支，点击实体化 / 收起整棵树
 * - 一级目录卡片：点击扇形延展 / 折回子笔记，子级继承父级低饱和分支色
 * - 独立散记 / 二级子笔记卡片：点击直接打开笔记正文
 * - 保留「墨线先行（pathLength）→ 卡片从父节点沿曲线绽放 → 标题错峰淡入」动画编排，
 *   配合外层纯位移、内层纯缩放的双层 `<motion.g>` 防漂移结构与点击扩散波纹
 */

const VB_W = 1000;
const VB_H = 800;
const CX = VB_W / 2;
const CY = VB_H / 2;

/* 椭圆极坐标轨道：适配 1000×800 画布纵横比，留足卡片水平间距 */
const RX1 = 215;
const RY1 = 185;
const RX1_PREVIEW = 172;
const RY1_PREVIEW = 148;
const RX2 = 365;
const RY2 = 322;

interface BranchTheme {
  main: string;
  soft: string;
  border: string;
  edge: string;
}

/**
 * 低饱和多分支色板（参考 Mind Elixir / SimpleMindMap 继承分支体系，
 * 色相压低并统一适配 Wisora 冷白底面）。
 */
const BRANCH_THEMES: readonly BranchTheme[] = [
  { main: '#3d6ea8', soft: '#edf4fc', border: '#c5daf1', edge: '#a6c2e2' },
  { main: '#38766d', soft: '#ebf6f3', border: '#bee0d9', edge: '#9ac9bf' },
  { main: '#5b5ea6', soft: '#f0f0fb', border: '#cdd0ef', edge: '#afb3e0' },
  { main: '#a06a34', soft: '#fbf3e9', border: '#e8cfa9', edge: '#d6b487' },
  { main: '#9c5268', soft: '#faedf2', border: '#e7c4d3', edge: '#d5a4b8' },
  { main: '#3a748c', soft: '#ebf5f9', border: '#bedbe8', edge: '#98c2d5' },
] as const;

const COLORS = {
  ink: '#1a1f26',
  ink2: '#4a5462',
  ink3: '#8892a0',
  line: '#e7ecf2',
  lineOrbit: '#dce4ee',
  accent: '#3d6ea8',
  accentSoft: '#e9f1fb',
  dark: '#2b2622',
  panel: '#ffffff',
  chipBg: '#f8fafc',
};

const EASE_OUT = [0.16, 1, 0.3, 1] as const;
const EASE_IN_OUT = [0.4, 0, 0.2, 1] as const;

interface Props {
  notes: TreeNode[];
  onOpen: (id: string) => void;
}

interface Node {
  note: TreeNode;
  depth: 1 | 2;
  children: TreeNode[];
  theme: BranchTheme;
}

interface PositionedNode {
  x: number;
  y: number;
  originX: number;
  originY: number;
  angle: number;
  stagger: number;
}

interface SectorArc {
  id: string;
  d: string;
  theme: BranchTheme;
}

interface Ripple {
  id: number;
  x: number;
  y: number;
  color: string;
}

function charUnits(ch: string): number {
  return /[\u2e80-\uffff]/.test(ch) ? 1 : 0.58;
}

function truncateTitle(raw: string, maxUnits: number): string {
  const text = raw.trim() || '无标题';
  let units = 0;
  let out = '';
  for (const ch of text) {
    const u = charUnits(ch);
    if (units + u > maxUnits) {
      return `${out.trimEnd()}…`;
    }
    units += u;
    out += ch;
  }
  return text;
}

function estimateTextWidth(text: string, fontSize: number): number {
  let units = 0;
  for (const ch of text) units += charUnits(ch);
  return Math.ceil(units * fontSize);
}

/**
 * 计算三级节点的卡片显示文案与宽高。
 */
function cardGeometry(v: Node): { label: string; width: number; height: number } {
  const isDir = v.children.length > 0;
  if (v.depth === 1 && isDir) {
    const label = truncateTitle(v.note.title, 9.5);
    const textW = estimateTextWidth(label, 12.5);
    const width = Math.max(98, Math.min(186, 34 + textW + 46));
    return { label, width, height: 34 };
  }
  if (v.depth === 1) {
    const label = truncateTitle(v.note.title, 9.5);
    const textW = estimateTextWidth(label, 12);
    const width = Math.max(90, Math.min(178, 32 + textW + 14));
    return { label, width, height: 32 };
  }
  const label = truncateTitle(v.note.title, 9);
  const textW = estimateTextWidth(label, 11.5);
  const width = Math.max(84, Math.min(168, 22 + textW + 22));
  return { label, width, height: 28 };
}

/**
 * 生成分支连接线三次贝塞尔路径：
 * - 一级连线：带微弱切向弧度的顺滑放射状主干
 * - 二级连线：从父卡片中心沿径向向外伸出、再柔和收束至子芯片卡片的枝杈曲线
 */
function branchPath(
  from: { x: number; y: number },
  to: { x: number; y: number },
  depth: 1 | 2,
): string {
  if (depth === 1) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy) || 1;
    const px = -dy / dist;
    const py = dx / dist;
    const c1x = from.x + dx * 0.35 + px * 7;
    const c1y = from.y + dy * 0.35 + py * 7;
    const c2x = from.x + dx * 0.72 + px * 3;
    const c2y = from.y + dy * 0.72 + py * 3;
    return `M ${from.x.toFixed(2)} ${from.y.toFixed(2)} C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${to.x.toFixed(2)} ${to.y.toFixed(2)}`;
  }

  const pLen = Math.hypot(from.x - CX, from.y - CY) || 1;
  const ux1 = (from.x - CX) / pLen;
  const uy1 = (from.y - CY) / pLen;

  const cLen = Math.hypot(to.x - CX, to.y - CY) || 1;
  const ux2 = (to.x - CX) / cLen;
  const uy2 = (to.y - CY) / cLen;

  const c1x = from.x + ux1 * 48;
  const c1y = from.y + uy1 * 48;
  const c2x = to.x - ux2 * 40;
  const c2y = to.y - uy2 * 40;

  return `M ${from.x.toFixed(2)} ${from.y.toFixed(2)} C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${to.x.toFixed(2)} ${to.y.toFixed(2)}`;
}

/**
 * 为展开的目录生成二级椭圆扇区弧线。
 */
function sectorArcPath(
  centerAngle: number,
  spread: number,
  rx: number,
  ry: number,
): string {
  const startAngle = centerAngle - spread / 2;
  const endAngle = centerAngle + spread / 2;
  const sx = CX + Math.cos(startAngle) * rx;
  const sy = CY + Math.sin(startAngle) * ry;
  const ex = CX + Math.cos(endAngle) * rx;
  const ey = CY + Math.sin(endAngle) * ry;
  const largeArc = spread > Math.PI ? 1 : 0;

  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${rx.toFixed(2)} ${ry.toFixed(2)} 0 ${largeArc} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

export const KnowledgeTree: React.FC<Props> = ({ notes, onOpen }) => {
  const prefersReduced = Boolean(useReducedMotion());
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '') || 'kt';

  const [openRoot, setOpenRoot] = useState(true);
  const [openDirs, setOpenDirs] = useState<Set<string>>(() => new Set());
  const [previewRoot, setPreviewRoot] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [rootHover, setRootHover] = useState(false);
  const [rootFocused, setRootFocused] = useState(false);
  const [rippleState, setRippleState] = useState<{ seq: number; items: Ripple[] }>({
    seq: 0,
    items: [],
  });

  /* 扁平列表 → 树。顶层 = parentId 为 null，并稳定分配分支色 */
  const roots = useMemo(() => notes.filter((n) => !n.parentId), [notes]);
  const childrenOf = useMemo(() => {
    const map = new Map<string, TreeNode[]>();
    for (const n of notes) {
      if (!n.parentId) continue;
      const arr = map.get(n.parentId) ?? [];
      arr.push(n);
      map.set(n.parentId, arr);
    }
    return map;
  }, [notes]);

  const themeByRootId = useMemo(() => {
    const map = new Map<string, BranchTheme>();
    roots.forEach((r, i) => {
      map.set(r.id, BRANCH_THEMES[i % BRANCH_THEMES.length]);
    });
    return map;
  }, [roots]);

  const visible = useMemo<Node[]>(() => {
    const showL1 = openRoot || previewRoot;
    if (!showL1) return [];
    const out: Node[] = [];
    for (const r of roots) {
      const kids = childrenOf.get(r.id) ?? [];
      const theme = themeByRootId.get(r.id) ?? BRANCH_THEMES[0];
      out.push({ note: r, depth: 1, children: kids, theme });
      if (openRoot && kids.length > 0 && openDirs.has(r.id)) {
        for (const k of kids) {
          out.push({ note: k, depth: 2, children: [], theme });
        }
      }
    }
    return out;
  }, [roots, childrenOf, themeByRootId, openRoot, previewRoot, openDirs]);

  /* 椭圆极坐标布局：一级均分椭圆轨道，二级围绕父角度按象限动态步长扇开 */
  const { layout, sectorArcs } = useMemo(() => {
    const pos = new Map<string, PositionedNode>();
    const arcs: SectorArc[] = [];
    const rx1 = !openRoot && previewRoot ? RX1_PREVIEW : RX1;
    const ry1 = !openRoot && previewRoot ? RY1_PREVIEW : RY1;
    const level1 = visible.filter((v) => v.depth === 1);

    level1.forEach((v, i) => {
      const a = -Math.PI / 2 + (i / Math.max(level1.length, 1)) * Math.PI * 2;
      pos.set(v.note.id, {
        x: CX + Math.cos(a) * rx1,
        y: CY + Math.sin(a) * ry1,
        originX: CX,
        originY: CY,
        angle: a,
        stagger: i * 0.032,
      });
    });

    for (const v of level1) {
      if (!openRoot || !openDirs.has(v.note.id)) continue;
      const kids = visible.filter((k) => k.note.parentId === v.note.id);
      const parentPos = pos.get(v.note.id);
      if (!parentPos || kids.length === 0) continue;

      const pa = parentPos.angle;
      const step = 0.22 + 0.2 * Math.abs(Math.sin(pa));
      const spread = Math.min(1.45, step * Math.max(kids.length - 1, 0));
      const mid = (kids.length - 1) / 2;

      if (kids.length >= 2) {
        arcs.push({
          id: v.note.id,
          d: sectorArcPath(pa, spread, RX2, RY2),
          theme: v.theme,
        });
      }

      kids.forEach((k, i) => {
        const a = kids.length === 1 ? pa : pa - spread / 2 + (i / (kids.length - 1)) * spread;
        const distFromCenter = Math.abs(i - mid);
        pos.set(k.note.id, {
          x: CX + Math.cos(a) * RX2,
          y: CY + Math.sin(a) * RY2,
          originX: parentPos.x,
          originY: parentPos.y,
          angle: a,
          stagger: distFromCenter * 0.045,
        });
      });
    }

    return { layout: pos, sectorArcs: arcs };
  }, [visible, openRoot, previewRoot, openDirs]);

  const spawnRipple = (x: number, y: number, color: string) => {
    if (prefersReduced) return;
    setRippleState((prev) => {
      const nextSeq = prev.seq + 1;
      return {
        seq: nextSeq,
        items: [...prev.items, { id: nextSeq, x, y, color }],
      };
    });
  };

  const toggleRoot = () => {
    spawnRipple(CX, CY, COLORS.accent);
    setPreviewRoot(false);
    setOpenRoot((v) => !v);
  };

  const toggleDir = (id: string, x: number, y: number, color: string) => {
    spawnRipple(x, y, color);
    setOpenDirs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleClick = (v: Node, x: number, y: number) => {
    if (v.children.length > 0) {
      if (!openRoot) setOpenRoot(true);
      toggleDir(v.note.id, x, y, v.theme.main);
    } else {
      onOpen(v.note.id);
    }
  };

  const activeFocusId = hoverId ?? focusId;
  const activeFocusNode = useMemo(
    () => (activeFocusId ? visible.find((v) => v.note.id === activeFocusId) ?? null : null),
    [activeFocusId, visible],
  );
  const inspected = activeFocusNode;
  const ghost = previewRoot && !openRoot;
  const showOrbit = visible.length > 0;

  const hintText = inspected
    ? `${inspected.note.title || '无标题'}${
        inspected.children.length > 0
          ? ` · ${inspected.children.length} 篇`
          : ` · ${new Date(inspected.note.updatedAt).toLocaleDateString('zh-CN')}`
      }`
    : '';
  const hintPillWidth = inspected ? Math.max(160, estimateTextWidth(hintText, 11) + 42) : 0;

  return (
    <svg
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      className="h-full w-full select-none"
      role="tree"
      aria-label="知识树"
    >
      <defs>
        <pattern
          id={`${uid}-dot-grid`}
          width="24"
          height="24"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="12" cy="12" r="1" fill="#cbd5e1" opacity="0.45" />
        </pattern>
        <radialGradient id={`${uid}-mask-grad`} cx="50%" cy="50%" r="52%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
          <stop offset="68%" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <mask id={`${uid}-grid-mask`}>
          <rect x="0" y="0" width={VB_W} height={VB_H} fill={`url(#${uid}-mask-grad)`} />
        </mask>
        <filter
          id={`${uid}-card-shadow`}
          x="-16%"
          y="-24%"
          width="132%"
          height="164%"
        >
          <feDropShadow
            dx="0"
            dy="2"
            stdDeviation="4"
            floodColor="#1a1f26"
            floodOpacity="0.06"
          />
        </filter>
        <filter
          id={`${uid}-root-shadow`}
          x="-20%"
          y="-30%"
          width="140%"
          height="180%"
        >
          <feDropShadow
            dx="0"
            dy="4"
            stdDeviation="8"
            floodColor="#1a1f26"
            floodOpacity="0.16"
          />
        </filter>
      </defs>

      {/* 现代白板微点阵背景（径向渐隐） */}
      <rect
        x="0"
        y="0"
        width={VB_W}
        height={VB_H}
        fill={`url(#${uid}-dot-grid)`}
        mask={`url(#${uid}-grid-mask)`}
        pointerEvents="none"
      />

      {/* 一级椭圆轨道：居中于 (CX, CY)，随根部展开同步呼吸缩放 */}
      <g transform={`translate(${CX},${CY})`} pointerEvents="none">
        <motion.ellipse
          rx={RX1}
          ry={RY1}
          fill="none"
          stroke={COLORS.ink3}
          strokeWidth={0.9}
          strokeDasharray="3 7"
          style={{ transformOrigin: '0px 0px' }}
          initial={false}
          animate={{
            scale: showOrbit ? (ghost ? 0.8 : 1) : 0.7,
            opacity: showOrbit ? (ghost ? 0.14 : 0.24) : 0,
          }}
          transition={{
            duration: prefersReduced ? 0.12 : 0.42,
            ease: EASE_OUT,
          }}
        />
      </g>

      {/* 二级椭圆扇区弧线：目录展开且有多个子页面时沿外环轨道铺开 */}
      <AnimatePresence>
        {sectorArcs.map((arc) => (
          <motion.path
            key={`arc-${arc.id}`}
            d={arc.d}
            fill="none"
            stroke={arc.theme.border}
            strokeWidth={1.1}
            strokeLinecap="round"
            pointerEvents="none"
            initial={prefersReduced ? { opacity: 0 } : { pathLength: 0, opacity: 0 }}
            animate={prefersReduced ? { opacity: 0.7 } : { pathLength: 1, opacity: 0.78 }}
            exit={
              prefersReduced
                ? { opacity: 0, transition: { duration: 0.1 } }
                : {
                    pathLength: 0,
                    opacity: 0,
                    transition: { duration: 0.24, ease: EASE_IN_OUT },
                  }
            }
            transition={{ duration: prefersReduced ? 0.12 : 0.36, ease: EASE_OUT }}
          />
        ))}
      </AnimatePresence>

      {/* 分支枝干连线：按分支继承色渲染，线先于卡片绘制 */}
      <AnimatePresence>
        {visible.map((v) => {
          const p = layout.get(v.note.id);
          const parent = v.note.parentId
            ? layout.get(v.note.parentId)
            : { x: CX, y: CY };
          if (!p || !parent) return null;

          const isHot =
            activeFocusId !== null &&
            (activeFocusId === v.note.id ||
              activeFocusId === v.note.parentId ||
              activeFocusNode?.note.parentId === v.note.id);

          const isDimmed = activeFocusId !== null && !isHot;
          const d = branchPath(parent, p, v.depth);

          const baseWidth = v.depth === 1 ? 1.7 : 1.3;
          const hotWidth = v.depth === 1 ? 2.3 : 1.9;
          const targetOpacity = ghost
            ? 0.48
            : isDimmed
              ? 0.28
              : isHot
                ? 1
                : 0.9;

          return (
            <motion.path
              key={`branch-${v.note.id}`}
              d={d}
              fill="none"
              strokeLinecap="round"
              pointerEvents="none"
              initial={prefersReduced ? { opacity: 0 } : { pathLength: 0, opacity: 0 }}
              animate={{
                d,
                pathLength: 1,
                opacity: targetOpacity,
                stroke: isHot ? v.theme.main : v.theme.edge,
                strokeWidth: isHot ? hotWidth : baseWidth,
              }}
              exit={
                prefersReduced
                  ? { opacity: 0, transition: { duration: 0.1 } }
                  : {
                      pathLength: 0,
                      opacity: 0,
                      transition: { duration: 0.22, ease: EASE_IN_OUT },
                    }
              }
              transition={{
                d: { duration: prefersReduced ? 0.12 : 0.34, ease: EASE_OUT },
                pathLength: {
                  duration: prefersReduced ? 0.12 : 0.36,
                  delay: prefersReduced ? 0 : Math.max(0, p.stagger - 0.02),
                  ease: EASE_OUT,
                },
                opacity: { duration: prefersReduced ? 0.12 : 0.24, ease: EASE_OUT },
                stroke: { duration: 0.18 },
                strokeWidth: { duration: 0.18 },
              }}
            />
          );
        })}
      </AnimatePresence>

      {/* 点击波纹反馈：用户点击触发，颜色继承所属分支色，播完即销毁 */}
      {rippleState.items.map((r) => (
        <g key={r.id} transform={`translate(${r.x},${r.y})`} pointerEvents="none">
          <motion.circle
            r={34}
            fill="none"
            stroke={r.color}
            strokeWidth={1.35}
            style={{ transformOrigin: '0px 0px' }}
            initial={{ scale: 0.28, opacity: 0.45 }}
            animate={{ scale: 1.35, opacity: 0 }}
            transition={{ duration: 0.55, ease: EASE_OUT }}
            onAnimationComplete={() =>
              setRippleState((prev) => ({
                ...prev,
                items: prev.items.filter((item) => item.id !== r.id),
              }))
            }
          />
        </g>
      ))}

      {/* 知识库中心主徽章（Root Hub） */}
      <g
        transform={`translate(${CX},${CY})`}
        className="cursor-pointer outline-none"
        role="treeitem"
        aria-label="知识库"
        aria-expanded={openRoot}
        tabIndex={0}
        onMouseEnter={() => {
          setRootHover(true);
          setPreviewRoot(true);
        }}
        onMouseLeave={() => {
          setRootHover(false);
          setPreviewRoot(false);
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(':focus-visible')) setRootFocused(true);
        }}
        onBlur={() => setRootFocused(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleRoot();
          }
        }}
        onClick={toggleRoot}
      >
        {/* 外围柔光描边环（悬停 / 键盘聚焦时显形） */}
        <motion.rect
          x={-71}
          y={-25}
          width={142}
          height={50}
          rx={25}
          fill="none"
          stroke={COLORS.accent}
          strokeWidth={rootFocused ? 1.6 : 1.25}
          strokeDasharray={rootFocused ? '3 2' : undefined}
          style={{ transformOrigin: '0px 0px' }}
          initial={false}
          animate={{
            scale: rootHover ? 1.03 : 0.98,
            opacity: rootFocused ? 0.95 : rootHover ? 0.35 : 0,
          }}
          transition={{ duration: prefersReduced ? 0.12 : 0.24, ease: EASE_OUT }}
        />

        <motion.g
          style={{ transformOrigin: '0px 0px' }}
          initial={false}
          animate={{ scale: rootHover ? 1.04 : 1 }}
          transition={{ duration: prefersReduced ? 0.12 : 0.2, ease: EASE_OUT }}
        >
          {/* 主体深石墨胶囊 */}
          <rect
            x={-66}
            y={-20}
            width={132}
            height={40}
            rx={20}
            fill={COLORS.dark}
            filter={`url(#${uid}-root-shadow)`}
          />

          {/* 左侧 Wisora 双环圆点标识 */}
          <circle
            cx={-46}
            cy={0}
            r={8.5}
            fill="rgba(255,255,255,0.12)"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth={1}
          />
          <circle cx={-46} cy={0} r={3.2} fill="#ffffff" />

          {/* 标题 */}
          <text
            x={-29}
            y={4.5}
            textAnchor="start"
            fontSize={13}
            fontWeight={600}
            fill="#ffffff"
          >
            知识库
          </text>

          {/* 右侧总笔记数微胶囊 */}
          <rect
            x={24}
            y={-9.5}
            width={32}
            height={19}
            rx={9.5}
            fill="rgba(255,255,255,0.14)"
          />
          <text
            x={40}
            y={3.8}
            textAnchor="middle"
            fontSize={10.5}
            fontWeight={500}
            fontFamily="ui-monospace, monospace"
            fill="rgba(255,255,255,0.92)"
          >
            {notes.length}
          </text>
        </motion.g>
      </g>

      {/* 一级目录卡片、一级散记卡片与二级子芯片卡片（双层嵌套隔离位移与缩放） */}
      <AnimatePresence>
        {visible.map((v) => {
          const p = layout.get(v.note.id);
          if (!p) return null;

          const isDir = v.children.length > 0;
          const isOpen = openDirs.has(v.note.id);
          const isHot = activeFocusId === v.note.id;
          const isParentRelated =
            activeFocusNode?.note.parentId === v.note.id ||
            v.note.parentId === activeFocusId;
          const isDimmed = activeFocusId !== null && !isHot && !isParentRelated;

          const { label, width, height } = cardGeometry(v);
          const count = v.children.length;
          const targetOpacity = ghost ? 0.44 : isDimmed ? 0.36 : 1;
          const hoverScale = isHot && !prefersReduced ? 1.03 : 1;

          return (
            <motion.g
              key={`node-${v.note.id}`}
              initial={
                prefersReduced
                  ? { x: p.x, y: p.y }
                  : { x: p.originX, y: p.originY }
              }
              animate={{ x: p.x, y: p.y }}
              exit={
                prefersReduced
                  ? { x: p.x, y: p.y }
                  : {
                      x: p.originX,
                      y: p.originY,
                      transition: { duration: 0.24, ease: EASE_IN_OUT },
                    }
              }
              transition={{
                duration: prefersReduced ? 0.12 : 0.38,
                delay: prefersReduced ? 0 : p.stagger,
                ease: EASE_OUT,
              }}
            >
              <motion.g
                className="cursor-pointer outline-none"
                role="treeitem"
                aria-label={v.note.title || '无标题'}
                aria-expanded={isDir ? isOpen : undefined}
                tabIndex={0}
                style={{ transformOrigin: '0px 0px' }}
                initial={
                  prefersReduced ? { opacity: 0 } : { scale: 0.55, opacity: 0 }
                }
                animate={{ scale: hoverScale, opacity: targetOpacity }}
                exit={
                  prefersReduced
                    ? { opacity: 0, transition: { duration: 0.1 } }
                    : {
                        scale: 0.45,
                        opacity: 0,
                        transition: { duration: 0.2, ease: EASE_IN_OUT },
                      }
                }
                transition={{
                  scale: {
                    duration: prefersReduced ? 0.12 : 0.26,
                    delay: prefersReduced || isHot ? 0 : p.stagger,
                    ease: EASE_OUT,
                  },
                  opacity: {
                    duration: prefersReduced ? 0.12 : 0.24,
                    delay: prefersReduced ? 0 : p.stagger,
                    ease: EASE_OUT,
                  },
                }}
                onMouseEnter={() => setHoverId(v.note.id)}
                onMouseLeave={() =>
                  setHoverId((cur) => (cur === v.note.id ? null : cur))
                }
                onFocus={(e) => {
                  if (e.currentTarget.matches(':focus-visible')) {
                    setFocusId(v.note.id);
                  }
                }}
                onBlur={() =>
                  setFocusId((cur) => (cur === v.note.id ? null : cur))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleClick(v, p.x, p.y);
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleClick(v, p.x, p.y);
                }}
              >
                {/* 键盘焦点外轮廓 */}
                {focusId === v.note.id && (
                  <rect
                    x={-width / 2 - 4}
                    y={-height / 2 - 4}
                    width={width + 8}
                    height={height + 8}
                    rx={v.depth === 1 ? 13 : 11}
                    fill="none"
                    stroke={v.theme.main}
                    strokeWidth={1.5}
                    strokeDasharray="3 2"
                  />
                )}

                {v.depth === 1 && isDir ? (
                  /* -------------------- 一级目录卡片 -------------------- */
                  <>
                    <rect
                      x={-width / 2}
                      y={-height / 2}
                      width={width}
                      height={height}
                      rx={10}
                      fill={isOpen || isHot ? v.theme.soft : COLORS.panel}
                      stroke={isOpen || isHot ? v.theme.main : COLORS.lineOrbit}
                      strokeWidth={isOpen || isHot ? 1.5 : 1}
                      filter={`url(#${uid}-card-shadow)`}
                    />

                    {/* 左侧文件夹徽标底框 */}
                    <rect
                      x={-width / 2 + 7}
                      y={-10}
                      width={20}
                      height={20}
                      rx={6}
                      fill={isOpen || isHot ? v.theme.main : v.theme.soft}
                    />
                    <svg
                      x={-width / 2 + 11}
                      y={-6}
                      width={12}
                      height={12}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke={isOpen || isHot ? '#ffffff' : v.theme.main}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      pointerEvents="none"
                    >
                      {isOpen ? (
                        <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
                      ) : (
                        <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
                      )}
                    </svg>

                    {/* 卡片标题（轻微滞后淡入，位移初段不糊） */}
                    <motion.text
                      x={-width / 2 + 34}
                      y={4.2}
                      textAnchor="start"
                      fontSize={12.5}
                      fontWeight={500}
                      fill={COLORS.ink}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{
                        duration: prefersReduced ? 0.12 : 0.22,
                        delay: prefersReduced ? 0 : p.stagger + 0.05,
                        ease: EASE_OUT,
                      }}
                    >
                      {label}
                    </motion.text>

                    {/* 右侧数量徽标与展开符号 */}
                    <rect
                      x={width / 2 - 38}
                      y={-9}
                      width={20}
                      height={18}
                      rx={9}
                      fill={isOpen || isHot ? v.theme.main : v.theme.soft}
                    />
                    <text
                      x={width / 2 - 28}
                      y={3.4}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight={600}
                      fontFamily="ui-monospace, monospace"
                      fill={isOpen || isHot ? '#ffffff' : v.theme.main}
                    >
                      {count}
                    </text>
                    <text
                      x={width / 2 - 11}
                      y={4}
                      textAnchor="middle"
                      fontSize={11}
                      fontFamily="ui-monospace, monospace"
                      fill={isOpen || isHot ? v.theme.main : COLORS.ink3}
                    >
                      {isOpen ? '−' : '+'}
                    </text>
                  </>
                ) : v.depth === 1 ? (
                  /* -------------------- 一级独立散记卡片 -------------------- */
                  <>
                    <rect
                      x={-width / 2}
                      y={-height / 2}
                      width={width}
                      height={height}
                      rx={9}
                      fill={isHot ? v.theme.soft : COLORS.panel}
                      stroke={isHot ? v.theme.main : COLORS.lineOrbit}
                      strokeWidth={isHot ? 1.4 : 1}
                      filter={`url(#${uid}-card-shadow)`}
                    />
                    <svg
                      x={-width / 2 + 10}
                      y={-6.5}
                      width={13}
                      height={13}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke={v.theme.main}
                      strokeWidth={1.9}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      pointerEvents="none"
                    >
                      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                      <path d="M10 13H8" />
                      <path d="M16 17H8" />
                    </svg>
                    <motion.text
                      x={-width / 2 + 30}
                      y={4}
                      textAnchor="start"
                      fontSize={12}
                      fontWeight={isHot ? 500 : 400}
                      fill={isHot ? COLORS.ink : COLORS.ink2}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{
                        duration: prefersReduced ? 0.12 : 0.22,
                        delay: prefersReduced ? 0 : p.stagger + 0.05,
                        ease: EASE_OUT,
                      }}
                    >
                      {label}
                    </motion.text>
                  </>
                ) : (
                  /* -------------------- 二级子笔记轻芯片卡片 -------------------- */
                  <>
                    <rect
                      x={-width / 2}
                      y={-height / 2}
                      width={width}
                      height={height}
                      rx={8}
                      fill={isHot ? COLORS.panel : COLORS.chipBg}
                      stroke={isHot ? v.theme.main : v.theme.border}
                      strokeWidth={isHot ? 1.35 : 1}
                      filter={isHot ? `url(#${uid}-card-shadow)` : undefined}
                    />
                    <circle
                      cx={-width / 2 + 11.5}
                      cy={0}
                      r={2.8}
                      fill={v.theme.main}
                    />
                    <motion.text
                      x={-width / 2 + 20}
                      y={3.8}
                      textAnchor="start"
                      fontSize={11.5}
                      fontWeight={isHot ? 500 : 400}
                      fill={isHot ? COLORS.ink : COLORS.ink2}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{
                        duration: prefersReduced ? 0.12 : 0.2,
                        delay: prefersReduced ? 0 : p.stagger + 0.05,
                        ease: EASE_OUT,
                      }}
                    >
                      {label}
                    </motion.text>
                    {isHot && (
                      <svg
                        x={width / 2 - 16}
                        y={-5.5}
                        width={11}
                        height={11}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke={v.theme.main}
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        pointerEvents="none"
                      >
                        <path d="M7 17 17 7" />
                        <path d="M7 7h10v10" />
                      </svg>
                    )}
                  </>
                )}
              </motion.g>
            </motion.g>
          );
        })}
      </AnimatePresence>

      {/* 底部悬停 / 聚焦摘要胶囊 */}
      <AnimatePresence>
        {inspected && (
          <motion.g
            key="tree-info-hint"
            pointerEvents="none"
            initial={
              prefersReduced
                ? { x: CX, y: VB_H - 32, opacity: 0 }
                : { x: CX, y: VB_H - 26, opacity: 0 }
            }
            animate={{ x: CX, y: VB_H - 32, opacity: 1 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : { x: CX, y: VB_H - 28, opacity: 0 }
            }
            transition={{ duration: prefersReduced ? 0.1 : 0.18, ease: EASE_OUT }}
          >
            <rect
              x={-hintPillWidth / 2}
              y={-13}
              width={hintPillWidth}
              height={26}
              rx={13}
              fill={COLORS.panel}
              stroke={COLORS.line}
              strokeWidth={1}
              filter={`url(#${uid}-card-shadow)`}
            />
            <circle
              cx={-hintPillWidth / 2 + 14}
              cy={0}
              r={3}
              fill={inspected.theme.main}
            />
            <text
              x={-hintPillWidth / 2 + 24}
              y={3.8}
              textAnchor="start"
              fontSize={11}
              fill={COLORS.ink2}
              fontFamily="ui-monospace, monospace"
            >
              {hintText}
            </text>
          </motion.g>
        )}
      </AnimatePresence>
    </svg>
  );
};

export default KnowledgeTree;
