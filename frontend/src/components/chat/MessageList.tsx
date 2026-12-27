import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Check,
  CheckCheck,
  FileText,
  Folder,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import type { Conversation, Friend, Message } from '@/types/chat';
import {
  CHAT_COLUMN,
  FILE_KIND_LABEL,
  fileKind,
  formatBytes,
  formatClock,
  formatDayDivider,
  isPreviewableImage,
  peerAvatarClassIn,
  peerNameClassIn,
} from '@/lib/chat-utils';
import { downloadChatAttachment } from '@/request/chat';
import { Avatar } from '@/components/Avatar';
import { ChatImage } from './ChatImage';

/**
 * 消息流（对齐 Studio 文档模块风格）。
 *
 * 复用工作台右侧 AI 面板的冷白卡片与石墨炭气泡语法：
 * - 我方消息：#2b2622 石墨炭底 + 白字
 * - 对方消息：#f5f8fb 浅冷灰底 + #f0f4f8 细描边
 * - 无气泡尾巴、无壁纸；统一 12.8px 正文与 10px 等宽时间戳
 * - 头像缩小至 28px（size="sm"），同人 5 分钟内连续消息自动分组
 */

/** 同一个人的连续消息在这个时间窗口内视为一组 */
const GROUP_WINDOW_MS = 5 * 60 * 1000;

/** 距底部小于这个距离就算「在底部」 */
const BOTTOM_THRESHOLD = 80;

interface MessageListProps {
  conversation: Conversation; // 当前会话；决定是否群聊、头像如何取色
  messages: Message[]; // 消息列表，按时间正序
  friends: Friend[]; // 好友表；反查发送者名字与头像
  meId: string; // 当前用户 id；据此判断消息是否「我发的」
  loading: boolean; // true 时渲染骨架屏而不是消息
  /** 正在输入的人（会话里除我之外的成员） */
  typingUserIds: string[];
  onRetry: (messageId: string) => void; // 点「重发」时回调，传入发送失败的消息 id
  /** 点笔记卡片；不传时卡片不可点 */
  onOpenNote?: (noteId: string) => void;
  /** 点头像：把「要展示谁的主页」交给页面处理 */
  onOpenProfile?: (userId: string, name: string, at: { x: number; y: number }) => void;
}

interface RenderItem {
  message: Message; // 这一条消息
  /** 需要在该消息前插入日期分隔 */
  dayDivider?: string;
  /** 一组连续消息的起始（要显示发送者名） */
  startOfGroup: boolean;
  /** 一组连续消息的结束（头像与小圆角挂在这里） */
  endOfGroup: boolean;
}

/**
 * 气泡圆角（四个角分开写，避免同类工具类覆盖竞争）。
 * 对齐文档模块 AI 面板：`rounded-[11px]` 搭配组尾侧 `4px` 小圆角。
 */
function bubbleRadius(mine: boolean, endOfGroup: boolean): string {
  const tailCorner = endOfGroup
    ? mine
      ? 'rounded-br-[4px]'
      : 'rounded-bl-[4px]'
    : undefined;

  const corners = [
    'rounded-tl-[11px]',
    'rounded-tr-[11px]',
    mine ? tailCorner ?? 'rounded-br-[11px]' : 'rounded-br-[11px]',
    mine ? 'rounded-bl-[11px]' : tailCorner ?? 'rounded-bl-[11px]',
  ];

  return corners.join(' ');
}

/* ------------------------------ 气泡内的附件 ------------------------------ */

const FileCard: React.FC<{ message: Message; mine: boolean }> = ({ message, mine }) => {
  const attachment = message.attachment;
  if (!attachment) return null;

  const kind = fileKind(attachment.name, attachment.mimeType);

  return (
    <div
      className={`flex items-center gap-2.5 rounded-[8px] border px-2.5 py-2 ${
        mine
          ? 'border-white/15 bg-white/10'
          : 'border-[#e7ecf2] bg-white'
      }`}
    >
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] ${
          mine ? 'bg-white/15 text-white' : 'bg-[#e9f1fb] text-[#3d6ea8]'
        }`}
      >
        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={`truncate text-[12px] font-medium ${
            mine ? 'text-white' : 'text-[#1a1f26]'
          }`}
        >
          {attachment.name}
        </p>
        <p
          className={`font-mono text-[10px] ${
            mine ? 'text-white/70' : 'text-[#8892a0]'
          }`}
        >
          {FILE_KIND_LABEL[kind]} · {formatBytes(attachment.size)}
        </p>
      </div>
      {/* 下载必须走接口取流，携带 Authorization 头 */}
      <button
        type="button"
        onClick={() => void downloadChatAttachment(attachment.id, attachment.name)}
        className={`shrink-0 rounded px-1.5 py-0.5 text-[11.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 ${
          mine
            ? 'text-white hover:bg-white/15 focus-visible:outline-white'
            : 'text-[#3d6ea8] hover:underline focus-visible:outline-[#3d6ea8]'
        }`}
      >
        下载
      </button>
    </div>
  );
};

const NoteCard: React.FC<{
  message: Message;
  mine: boolean;
  onOpenNote?: (noteId: string) => void;
}> = ({ message, mine, onOpenNote }) => {
  const note = message.note;
  if (!note) return null;

  const isFolder = note.kind === 'folder';

  return (
    <button
      type="button"
      onClick={() => onOpenNote?.(note.noteId)}
      className={`w-full rounded-[8px] border px-2.5 py-2 text-left transition-colors ${
        mine
          ? 'border-white/15 bg-white/10 hover:bg-white/15'
          : 'border-[#e7ecf2] bg-white hover:bg-[#f5f8fb]'
      }`}
    >
      <div className="flex items-center gap-2">
        {isFolder ? (
          <Folder
            className={`h-3.5 w-3.5 shrink-0 ${mine ? 'text-white' : 'text-[#3d6ea8]'}`}
            aria-hidden="true"
          />
        ) : (
          <FileText
            className={`h-3.5 w-3.5 shrink-0 ${mine ? 'text-white' : 'text-[#3d6ea8]'}`}
            aria-hidden="true"
          />
        )}
        <span
          className={`truncate text-[12px] font-medium ${
            mine ? 'text-white' : 'text-[#1a1f26]'
          }`}
        >
          {note.title}
        </span>
      </div>
      <p
        className={`mt-0.5 font-mono text-[10px] ${
          mine ? 'text-white/70' : 'text-[#8892a0]'
        }`}
      >
        {isFolder
          ? note.childCount > 0
            ? `目录 · 含 ${note.childCount} 个子页面`
            : '目录'
          : '笔记'}
        <span
          className={`ml-1.5 font-sans font-medium ${
            mine ? 'text-white' : 'text-[#3d6ea8]'
          }`}
        >
          点击打开
        </span>
      </p>
    </button>
  );
};

/* ------------------------------ 主组件 ------------------------------ */

export const MessageList: React.FC<MessageListProps> = ({
  conversation,
  messages,
  friends,
  meId,
  loading,
  typingUserIds,
  onRetry,
  onOpenNote,
  onOpenProfile,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const [showJumpButton, setShowJumpButton] = useState(false);

  const isGroup = conversation.kind === 'group';

  const items = useMemo(() => {
    const result: RenderItem[] = [];
    for (let index = 0; index < messages.length; index++) {
      const message = messages[index];
      const previous = messages[index - 1];
      const next = messages[index + 1];

      const dayChanged =
        !previous ||
        new Date(previous.createdAt).toDateString() !==
          new Date(message.createdAt).toDateString();

      const gap = previous
        ? new Date(message.createdAt).getTime() -
          new Date(previous.createdAt).getTime()
        : Number.POSITIVE_INFINITY;

      const sameSenderAsPrev =
        !!previous && previous.senderId === message.senderId && !dayChanged;
      const startOfGroup = !sameSenderAsPrev || gap > GROUP_WINDOW_MS;

      const nextSameSender =
        !!next &&
        next.senderId === message.senderId &&
        new Date(next.createdAt).toDateString() ===
          new Date(message.createdAt).toDateString() &&
        new Date(next.createdAt).getTime() -
          new Date(message.createdAt).getTime() <=
          GROUP_WINDOW_MS;

      result.push({
        message,
        dayDivider: dayChanged ? formatDayDivider(message.createdAt) : undefined,
        startOfGroup,
        endOfGroup: !nextSameSender,
      });
    }
    return result;
  }, [messages]);

  const scrollToBottom = (smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    atBottomRef.current = true;
    setShowJumpButton(false);
  };

  useEffect(() => {
    scrollToBottom(false);
  }, [conversation.id]);

  useEffect(() => {
    if (atBottomRef.current) scrollToBottom(false);
  }, [messages.length]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    atBottomRef.current = distance < BOTTOM_THRESHOLD;
    setShowJumpButton(!atBottomRef.current && messages.length > 6);
  };

  const typingNames = typingUserIds
    .map((id) => friends.find((f) => f.id === id)?.name)
    .filter(Boolean)
    .join('、');

  return (
    <div className="relative min-h-0 flex-1 bg-white">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="chat-scroll h-full overflow-y-auto overscroll-contain bg-white px-4 py-3"
        data-testid="chat-message-list"
      >
        {loading ? (
          <div className={`${CHAT_COLUMN} space-y-3 pt-4`}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-end gap-2">
                <div
                  className={`h-7 w-7 shrink-0 animate-pulse rounded-full bg-black/[0.06] ${
                    i === 1 ? 'invisible' : ''
                  }`}
                />
                <div className="h-12 w-2/5 animate-pulse rounded-[11px] bg-black/[0.045]" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <p className="text-[13px] font-medium text-[#1a1f26]">还没有消息</p>
            <p className="mt-1 text-[12px] text-[#8892a0]">发一条消息开始对话吧</p>
          </div>
        ) : (
          <div className={`${CHAT_COLUMN} flex min-h-full flex-col justify-end`}>
            {items.map((item) => {
              const { message, dayDivider, startOfGroup, endOfGroup } = item;
              const mine = message.senderId === meId;
              const sender = friends.find((f) => f.id === message.senderId);

              const meta = (
                <span
                  className={`inline-flex items-center gap-1 font-mono text-[10px] ${
                    mine ? 'text-white/65' : 'text-[#8892a0]'
                  }`}
                >
                  <span>{formatClock(message.createdAt)}</span>
                  {mine && (
                    <>
                      {message.status === 'sending' && (
                        <Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
                      )}
                      {message.status === 'sent' && (
                        <Check className="h-3 w-3" aria-label="已发送" />
                      )}
                      {message.status === 'read' && (
                        <CheckCheck
                          className="h-3 w-3 text-white/85"
                          aria-label="已读"
                        />
                      )}
                      {message.status === 'failed' && (
                        <button
                          type="button"
                          onClick={() => onRetry(message.id)}
                          className="flex items-center gap-0.5 font-sans font-medium text-red-300 hover:text-red-200 hover:underline"
                        >
                          <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                          重发
                        </button>
                      )}
                    </>
                  )}
                </span>
              );

              return (
                <React.Fragment key={message.id}>
                  {dayDivider && (
                    <div className="my-2.5 flex justify-center">
                      <span className="rounded-full border border-[#e7ecf2] bg-[#f5f8fb] px-2.5 py-0.5 font-mono text-[10.5px] text-[#8892a0]">
                        {dayDivider}
                      </span>
                    </div>
                  )}

                  <div
                    className={`flex items-end gap-2 ${
                      mine ? 'justify-end' : 'justify-start'
                    } ${startOfGroup ? 'mt-2.5' : 'mt-1'}`}
                  >
                    {!mine &&
                      (endOfGroup ? (
                        <button
                          type="button"
                          aria-label={`查看 ${sender?.name ?? '对方'} 的主页`}
                          className="shrink-0 rounded-full transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8]"
                          onClick={(e) => {
                            const r = e.currentTarget.getBoundingClientRect();
                            onOpenProfile?.(message.senderId, sender?.name ?? '对方', {
                              x: r.left + r.width / 2,
                              y: r.top + r.height,
                            });
                          }}
                        >
                          <Avatar
                            id={message.senderId}
                            name={sender?.name ?? '?'}
                            size="sm"
                            fill={peerAvatarClassIn(conversation, message.senderId)}
                          />
                        </button>
                      ) : (
                        <span className="h-7 w-7 shrink-0" aria-hidden="true" />
                      ))}

                    <div className="flex max-w-[min(520px,78%)] flex-col">
                      {isGroup && !mine && startOfGroup && (
                        <span
                          className={`mb-0.5 pl-1 text-[11.5px] font-medium ${peerNameClassIn(
                            conversation,
                            message.senderId,
                          )}`}
                        >
                          {sender?.name ?? '未知成员'}
                        </span>
                      )}

                      <div
                        className={`${bubbleRadius(
                          mine,
                          endOfGroup,
                        )} px-3 py-2 text-[12.8px] leading-relaxed ${
                          mine
                            ? 'bg-[#2b2622] text-white'
                            : 'border border-[#f0f4f8] bg-[#f5f8fb] text-[#1a1f26]'
                        }`}
                      >
                        {message.kind === 'image' && message.attachment && (
                          <div className="mb-1.5">
                            {isPreviewableImage(message.attachment) ? (
                              <ChatImage attachment={message.attachment} />
                            ) : (
                              <div className="flex h-32 w-56 items-center justify-center rounded-lg bg-black/[0.05] text-[12px] text-[#8892a0]">
                                图片预览不可用
                              </div>
                            )}
                          </div>
                        )}

                        {message.kind === 'file' && (
                          <div className={message.text ? 'mb-1.5' : ''}>
                            <FileCard message={message} mine={mine} />
                          </div>
                        )}

                        {message.kind === 'note' && (
                          <div className={message.text ? 'mb-1.5' : ''}>
                            <NoteCard
                              message={message}
                              mine={mine}
                              onOpenNote={onOpenNote}
                            />
                          </div>
                        )}

                        {message.text && (
                          <p className="whitespace-pre-wrap break-words">{message.text}</p>
                        )}

                        <div className="mt-1 flex justify-end">{meta}</div>
                      </div>
                    </div>
                  </div>
                </React.Fragment>
              );
            })}

            {typingNames && (
              <div className="mt-2.5 flex items-end gap-2">
                <span className="h-7 w-7 shrink-0" aria-hidden="true" />
                <div className="rounded-tl-[11px] rounded-tr-[11px] rounded-br-[11px] rounded-bl-[4px] border border-[#f0f4f8] bg-[#f5f8fb] px-3 py-2.5">
                  <span
                    className="flex items-center gap-1.5"
                    aria-label={`${typingNames} 正在输入`}
                  >
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#8892a0]"
                        style={{ animationDelay: `${i * 120}ms` }}
                      />
                    ))}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {showJumpButton && (
        <button
          type="button"
          onClick={() => scrollToBottom(true)}
          aria-label="回到最新"
          title="回到最新"
          className="absolute right-4 bottom-4 flex h-9 w-9 items-center justify-center rounded-full border border-[#e7ecf2] bg-white text-[#3d6ea8] shadow-md transition-colors hover:bg-[#f5f8fb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8]"
        >
          <ArrowDown className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
