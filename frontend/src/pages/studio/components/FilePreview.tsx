import { useEffect, useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { Code, Download, Eye, FileText } from 'lucide-react';
import type { FileNode, ThemeColors } from './FileExplorer';

interface FilePreviewProps {
  file: FileNode;
  colors: ThemeColors;
}

type PreviewCategory = 'markdown' | 'text' | 'pdf' | 'image' | 'unsupported';

/** 根据 kind / mimeType / 文件名后缀判断预览方式 */
function getPreviewCategory(node: FileNode): PreviewCategory {
  const mime = (node.mimeType ?? node.file?.type ?? '').toLowerCase();
  const name = node.name.toLowerCase();

  if (node.kind === 'markdown' || mime === 'text/markdown' || /\.(md|markdown)$/.test(name)) {
    return 'markdown';
  }
  if (node.kind === 'pdf' || mime === 'application/pdf' || name.endsWith('.pdf')) {
    return 'pdf';
  }
  if (
    node.kind === 'image' ||
    mime.startsWith('image/') ||
    /\.(png|jpe?g|gif|webp|bmp|ico)$/.test(name)
  ) {
    return 'image';
  }
  if (
    node.kind === 'text' ||
    mime.startsWith('text/') ||
    /\.(txt|json|ts|tsx|js|jsx|vue|css|scss|less|html|yml|yaml|xml|csv|log|py|go|rs|sql|sh|env)$/.test(
      name,
    ) ||
    /^\.env(\..+)?$/.test(name)
  ) {
    return 'text';
  }
  return 'unsupported';
}

export default function FilePreview({ file, colors }: FilePreviewProps) {
  const category = getPreviewCategory(file);
  const [textContent, setTextContent] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mdMode, setMdMode] = useState<'rendered' | 'source'>('rendered');
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  // 1. 为本地 File 生成并自动回收 Blob URL（PDF / 图片 / 下载共用）
  useEffect(() => {
    console.log('🚀',file)
    if (!file.file) {
      setObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(file.file);
    console.log('路径',url)
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // 2. 读取文本类文件内容（本地 File.text() 或远端签名直链）
  useEffect(() => {
    let cancelled = false;
    setError(null);
    setTextContent('');

    if (category !== 'markdown' && category !== 'text') {
      setLoading(false);
      return;
    }

    const loadText = async () => {
      setLoading(true);
      try {
        if (file.file) {
          const content = await file.file.text();
          if (!cancelled) setTextContent(content);
        } else if (file.url) {
          const res = await fetch(file.url);
          if (!res.ok) throw new Error(`加载失败（${res.status}）`);
          const content = await res.text();
          if (!cancelled) setTextContent(content);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '读取文件内容失败');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadText();
    return () => {
      cancelled = true;
    };
  }, [file, category]);

  // 3. 安全渲染 Markdown
  const renderedHtml = useMemo(() => {
    if (category !== 'markdown' || !textContent) return '';
    const raw = marked.parse(textContent, { async: false, gfm: true, breaks: true });
    return DOMPurify.sanitize(raw);
  }, [category, textContent]);

  const mediaSrc = objectUrl ?? file.url ?? null;
  const hasEntity = Boolean(file.file || file.url);

  return (
    <div className="flex h-full flex-col">
      {/* 顶部文件信息条 */}
      <div
        className="flex h-[34px] shrink-0 items-center gap-2 px-3.5 font-mono text-[11px]"
        style={{
          borderBottom: `1px solid ${colors.line2}`,
          background: colors.panel2,
          color: colors.ink3,
        }}
      >
        <FileText size={12} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate" style={{ color: colors.ink2 }}>
          {file.name}
        </span>

        {file.size && <span className="shrink-0">{file.size}</span>}

        {/* Markdown 预览/源码切换 */}
        {category === 'markdown' && hasEntity && (
          <button
            type="button"
            onClick={() => setMdMode((m) => (m === 'rendered' ? 'source' : 'rendered'))}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] transition-colors hover:bg-black/[0.05]"
            style={{ color: colors.ink2 }}
            title={mdMode === 'rendered' ? '查看源码' : '查看渲染结果'}
          >
            {mdMode === 'rendered' ? <Code size={11} /> : <Eye size={11} />}
            {mdMode === 'rendered' ? '源码' : '预览'}
          </button>
        )}

        {/* 下载按钮 */}
        {mediaSrc && (
          <a
            href={mediaSrc}
            download={file.name}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] transition-colors hover:bg-black/[0.05]"
            style={{ color: colors.ink2 }}
            title="下载文件"
          >
            <Download size={11} />
            下载
          </a>
        )}

        <span className="uppercase tracking-[0.12em]">readonly</span>
      </div>

      {/* 主预览区 */}
      <div className="min-h-0 flex-1 overflow-auto">
        {!hasEntity ? (
          <div className="grid h-full place-items-center px-6 text-center">
            <div className="space-y-1.5">
              <p className="text-[13px] font-medium" style={{ color: colors.ink2 }}>
                当前为示例占位文件
              </p>
              <p className="text-[12px]" style={{ color: colors.ink3 }}>
                请从左侧「＋」导入或拖入本地真实文件进行预览
              </p>
            </div>
          </div>
        ) : loading ? (
          <div className="grid h-full place-items-center">
            <span className="text-[12.5px]" style={{ color: colors.ink3 }}>
              正在读取文件内容…
            </span>
          </div>
        ) : error ? (
          <div className="grid h-full place-items-center px-6 text-center">
            <p className="text-[12.5px]" style={{ color: '#b91c1c' }}>
              {error}
            </p>
          </div>
        ) : category === 'markdown' ? (
          mdMode === 'rendered' ? (
            <div className="px-5 py-8 sm:px-14 sm:py-10">
              <div
                className="md-body mx-auto max-w-[680px]"
                dangerouslySetInnerHTML={{ __html: renderedHtml }}
              />
            </div>
          ) : (
            <pre
              className="mx-auto max-w-[780px] whitespace-pre-wrap break-words px-6 py-6 font-mono text-[12.5px] leading-[1.8]"
              style={{ color: colors.ink2 }}
            >
              {textContent || '（空文件）'}
            </pre>
          )
        ) : category === 'text' ? (
          <pre
            className="mx-auto max-w-[780px] whitespace-pre-wrap break-words px-6 py-6 font-mono text-[12.5px] leading-[1.8]"
            style={{ color: colors.ink2 }}
          >
            {textContent || '（空文件）'}
          </pre>
        ) : category === 'pdf' && mediaSrc ? (
          <iframe
            src={mediaSrc}
            title={file.name}
            className="h-full w-full border-0 bg-white"
          />
        ) : category === 'image' && mediaSrc ? (
          <div className="grid h-full place-items-center p-6" style={{ background: colors.bg }}>
            <img
              src={mediaSrc}
              alt={file.name}
              className="max-h-full max-w-full rounded-lg border object-contain shadow-sm"
              style={{ borderColor: colors.line }}
            />
          </div>
        ) : (
          <div className="grid h-full place-items-center px-6 text-center">
            <div className="space-y-3">
              <p className="text-[13px] font-medium" style={{ color: colors.ink }}>
                暂不支持在线预览此格式
              </p>
              <p className="text-[12px]" style={{ color: colors.ink3 }}>
                {file.name}
                {file.size ? ` · ${file.size}` : ''}
              </p>
              {mediaSrc && (
                <a
                  href={mediaSrc}
                  download={file.name}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] font-medium transition-colors hover:bg-black/[0.03]"
                  style={{ borderColor: colors.line, color: colors.ink2 }}
                >
                  <Download size={13} />
                  下载到本地查看
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}