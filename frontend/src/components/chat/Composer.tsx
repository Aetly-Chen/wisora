import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Paperclip, Upload, X } from 'lucide-react';
import { CHAT_COLUMN, CHAT_FILE_MAX_BYTES, formatBytes } from '@/lib/chat-utils';

/**
 * 输入区（对齐 Studio 文档模块右侧 AI 输入框）。
 *
 * 外框为 `rounded-[10px] border-[#e7ecf2]`，内部上层为 12.8px 文本域，
 * 下层工具条左侧放置 `#e9f1fb` / `#3d6ea8`「附件」胶囊按钮与提示文案，
 * 右侧放置 `26×26 rounded-[7px] bg-[#2b2622]` 发送按钮。
 */

/** 输入框最大高度，超过就内部滚动 */
const MAX_TEXTAREA_HEIGHT = 160;

interface ComposerProps {
  value: string; // 输入框文本，受控值
  onChange: (value: string) => void; // 文本变化时回传
  onSubmit: () => void; // 发送；Enter 在非输入法组合态触发
  /** 没有选中会话时为 true，整个输入区禁用 */
  disabled: boolean;
  sending: boolean; // 正在发送；按钮转圈并禁止再次提交
  upload?: { name: string; percent: number }; // 上传中的文件名与进度 0-100；有值时整行换成进度条
  onAttachFile: (file: File) => void; // 选中或拖入文件时回调，超限的已过滤
}

export const Composer: React.FC<ComposerProps> = ({
  value,
  onChange,
  onSubmit,
  disabled,
  sending,
  upload,
  onAttachFile,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);

  // 高度自增：先归零再按 scrollHeight 设，否则删字时高度不会回落
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
  }, [value]);

  // 切换会话时把焦点放回输入框，省去用户一次点击
  useEffect(() => {
    if (!disabled) textareaRef.current?.focus();
  }, [disabled]);

  const canSend = value.trim().length > 0 && !disabled && !sending && !upload;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter') return;

    // 输入法组合中：这个 Enter 属于输入法，不归我们管
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;

    if (e.shiftKey) return; // Shift+Enter 交给默认行为（换行）

    e.preventDefault();
    if (canSend) onSubmit();
  };

  const pickFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (file.size > CHAT_FILE_MAX_BYTES) return;
    onAttachFile(file);
  };

  return (
    <div
      onDragEnter={(e) => {
        if (disabled) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (disabled) return;
        e.preventDefault();
      }}
      onDragLeave={() => {
        dragDepth.current -= 1;
        if (dragDepth.current <= 0) {
          dragDepth.current = 0;
          setDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        if (disabled) return;
        pickFiles(e.dataTransfer.files);
      }}
      className={`shrink-0 border-t border-[#e7ecf2] px-4 py-2 transition-colors ${
        dragging ? 'bg-[#e9f1fb]/50' : 'bg-white'
      }`}
    >
      <div className={CHAT_COLUMN}>
        {upload ? (
          <div className="flex items-center gap-3 rounded-[10px] border border-[#e7ecf2] bg-white px-3 py-2.5">
            <Upload className="h-4 w-4 shrink-0 text-[#3d6ea8]" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] text-[#1a1f26]">{upload.name}</p>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[#f0f4f8]">
                <div
                  className="h-full rounded-full bg-[#3d6ea8] transition-[width] duration-150"
                  style={{ width: `${upload.percent}%` }}
                />
              </div>
            </div>
            <span className="shrink-0 font-mono text-[10.5px] text-[#8892a0]">
              {upload.percent}%
            </span>
          </div>
        ) : (
          <div
            className={`rounded-[10px] border bg-white transition-colors ${
              dragging
                ? 'border-[#3d6ea8]'
                : 'border-[#e7ecf2] focus-within:border-[#3d6ea8]'
            }`}
          >
            <textarea
              ref={textareaRef}
              value={value}
              rows={1}
              disabled={disabled}
              aria-label="消息输入框"
              placeholder={disabled ? '选择一个会话后开始输入' : '输入消息...'}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              className="w-full resize-none border-0 bg-transparent px-3 pb-1 pt-2 text-[12.8px] leading-relaxed text-[#1a1f26] placeholder:text-[#8892a0] focus:outline-none disabled:cursor-not-allowed"
            />

            <input
              ref={fileRef}
              type="file"
              hidden
              onChange={(e) => {
                pickFiles(e.target.files);
                // 清空以便连续选同一个文件也能触发 change
                e.target.value = '';
              }}
            />

            <div className="flex items-center gap-2 px-2 pb-1.5">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={disabled}
                title={`发送文件（单文件不超过 ${formatBytes(CHAT_FILE_MAX_BYTES)}）`}
                aria-label="发送附件"
                className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded-md bg-[#e9f1fb] px-2 py-0.5 text-[11px] font-medium text-[#3d6ea8] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3d6ea8] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Paperclip className="h-[11px] w-[11px]" aria-hidden="true" />
                附件
              </button>

              <span className="min-w-0 truncate font-mono text-[10px] text-[#8892a0]">
                {dragging ? '松开即可发送该文件' : 'Enter 发送 · Shift+Enter 换行'}
              </span>

              <span className="flex-1" />

              {value.trim() && (
                <button
                  type="button"
                  onClick={() => onChange('')}
                  aria-label="清空输入"
                  title="清空输入"
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-[#8892a0] transition-colors hover:bg-black/[0.05] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3d6ea8]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={onSubmit}
                disabled={!canSend}
                aria-label="发送"
                title="发送"
                className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-[7px] bg-[#2b2622] text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8] disabled:cursor-not-allowed disabled:opacity-30"
              >
                {sending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    aria-hidden="true"
                  >
                    <path d="M5 12h13M13 6l6 6-6 6" />
                  </svg>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
