import { useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  FileCode,
  FileText,
  Folder,
  FolderOpen,
  Image as ImageIcon,
} from 'lucide-react';

/** 文件树节点结构 */
export interface FileNode {
  id: string;
  name: string;
  type: 'directory' | 'file';
  mimeType?: string; // 存浏览器 file.type（如 'text/markdown'、'application/pdf'）
  size?: string;
  kind?: string;
  file?: File;       // 保留原始 File 对象，后续接上传接口或前端预览直接用
  url?: string; // 预留：后端签名直链
  children?: FileNode[];
}

/** Studio 主题色令牌（与 studio/index.tsx 的 COLORS 对齐） */
export interface ThemeColors {
  bg: string;
  panel: string;
  panel2: string;
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  line2: string;
  accent: string;
  accentSoft: string;
}

interface VSCodeFileExplorerProps {
  fileTree: FileNode[];
  colors: ThemeColors;
  activeFile: FileNode | null;
  setActiveFile: (file: FileNode) => void;
  setEditorView: (view: 'welcome' | 'file') => void;
}

/**
 * 获取统一冷白/石墨灰风格的节点图标。
 * 默认使用弱文字色 ink3，文件夹展开或节点激活时切为钢蓝 accent，避免彩虹色割裂页面气质。
 */
function renderNodeIcon(item: FileNode, isOpen: boolean, isActive: boolean, colors: ThemeColors) {
  const iconColor = isActive || (item.type === 'directory' && isOpen) ? colors.accent : colors.ink3;

  if (item.type === 'directory') {
    const Icon = isOpen ? FolderOpen : Folder;
    return <Icon size={13} className="shrink-0" style={{ color: iconColor }} aria-hidden="true" />;
  }

  const name = item.name.toLowerCase();
  if (name.endsWith('.md') || item.kind === 'text') {
    return <FileText size={13} className="shrink-0" style={{ color: iconColor }} aria-hidden="true" />;
  }
  if (name.endsWith('.pdf')) {
    return <BookOpen size={13} className="shrink-0" style={{ color: iconColor }} aria-hidden="true" />;
  }
  if (name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.webp') || item.kind === 'image') {
    return <ImageIcon size={13} className="shrink-0" style={{ color: iconColor }} aria-hidden="true" />;
  }
  return <FileCode size={13} className="shrink-0" style={{ color: iconColor }} aria-hidden="true" />;
}

/**
 * 左侧文件树（冷白极简风，对齐「笔记」「对话」列表节奏与无障碍规范）。
 */
export default function VSCodeFileExplorer({
  fileTree,
  colors,
  activeFile,
  setActiveFile,
  setEditorView,
}: VSCodeFileExplorerProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set(['dir-docs']));

  const toggleFolder = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderNode = (node: FileNode) => {
    const isDirectory = node.type === 'directory';
    const isOpen = isDirectory && expandedIds.has(node.id);
    const isActive = !isDirectory && activeFile?.id === node.id;

    const handleRowClick = () => {
      if (isDirectory) {
        toggleFolder(node.id);
      } else {
        setActiveFile(node);
        setEditorView('file');
      }
    };

    return (
      <div key={node.id} className="w-full">
        <button
          type="button"
          onClick={handleRowClick}
          title={node.name}
          aria-expanded={isDirectory ? isOpen : undefined}
          aria-current={isActive ? 'page' : undefined}
          className="studio-tree-row group mx-1.5 flex min-h-[28px] w-[calc(100%-12px)] items-center gap-1.5 rounded-md px-1.5 text-left transition-colors duration-150 hover:bg-black/[0.04]"
          style={{
            backgroundColor: isActive ? colors.accentSoft : undefined,
          }}
        >

          {/* 展开/折叠箭头（与 notesList 对齐：14px 占位） */}
          <span className="flex h-[18px] w-[14px] shrink-0 items-center justify-center" style={{ color: colors.ink3 }}>
            {isDirectory ? (
              <ChevronRight
                size={11}
                aria-hidden="true"
                style={{
                  transform: isOpen ? 'rotate(90deg)' : 'none',
                  transition: 'transform 150ms ease',
                }}
              />
            ) : null}
          </span>

          {/* 类型图标 */}
          {renderNodeIcon(node, isOpen, isActive, colors)}

          {/* 名称：平时省略号，hover / focus-visible 且溢出时平滑滚动显示全名 */}
          <span
            className="studio-tree-label flex-1 text-[12.5px] leading-[1.4]"
            style={{
              color: isActive ? colors.ink : colors.ink2,
              fontWeight: isActive ? 500 : 400,
            }}
          >
            <span>{node.name}</span>
          </span>

          {/* 文件大小：仅 hover/focus 时出现，平时不占文本宽度 */}
          {!isDirectory && node.size && (
            <span
              className="hidden shrink-0 font-mono text-[10px] group-hover:inline group-focus-visible:inline"
              style={{ color: colors.ink3 }}
            >
              {node.size}
            </span>
          )}
        </button>

        {/* 子目录递归渲染 + 淡雅纵向缩进参考线 */}
        {isDirectory && isOpen && node.children && node.children.length > 0 && (
          <div
            className="ml-[19px] flex flex-col border-l pl-1"
            style={{ borderColor: colors.line }}
          >
            {node.children.map((child) => renderNode(child))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="select-none py-0.5">
      {fileTree.map((node) => renderNode(node))}
    </div>
  );
}
