import React from 'react';
import { Pin, VolumeX, Search } from 'lucide-react';
import type { Conversation, Friend, Message } from '@/types/chat';
import { formatListTime, peerAvatarClass } from '@/lib/chat-utils';
import { conversationPeer, conversationTitle } from '@/stores/useChatStore';
import { VirtualList } from '@/components/VirtualList';
import { Avatar } from '@/components/Avatar';

/**
 * 左侧会话列表（对齐 Studio 文档模块风格）。
 *
 * 采用紧凑 48px 行高 + 28px 头像，与工作台左侧文件/笔记列表保持同频节奏；
 * 选中态使用浅钢蓝底 `#e9f1fb` 配左侧 2px `#3d6ea8` 竖线，
 * 代替全行高饱和深蓝反白。
 */

const ROW_HEIGHT = 48;

/**
 * 会话行里的摘要文案。
 *
 * 附件类消息不能直接显示 text（往往是空的），
 * 要按 kind 给出「[文件] 票据鉴权时序图.pdf」这种可读摘要，
 * 否则列表里会出现一整列空白。
 */
function messagePreview(message: Message | null, meId: string): string {
  if (!message) return '还没有消息';

  const prefix = message.senderId === meId ? '我：' : '';

  switch (message.kind) {
    case 'file':
      return `${prefix}[文件] ${message.attachment?.name ?? ''}`;
    case 'image':
      return `${prefix}[图片] ${message.text ?? message.attachment?.name ?? ''}`;
    case 'note':
      return `${prefix}[笔记] ${message.note?.title ?? ''}`;
    default:
      return `${prefix}${message.text ?? ''}`;
  }
}

interface ConversationListProps {
  conversations: Conversation[]; // 会话列表，已按置顶与活跃时间排序
  friends: Friend[]; // 好友表；用来推导单聊标题与头像
  meId: string; // 当前用户 id；推导标题时排除自己
  activeId?: string; // 当前打开的会话 id；命中时高亮指示条
  loading: boolean; // true 时渲染骨架屏
  keyword: string; // 搜索关键词，受控值
  /** 会话 id → 正在输入的人 */
  typing: Record<string, string[]>;
  onKeywordChange: (value: string) => void; // 搜索框输入变化时回传新关键词
  onOpen: (id: string) => void; // 点击行或回车打开该会话
  onNewChat: () => void; // 点计数栏「＋」或空态按钮打开新建聊天
  onContextMenu: (e: React.MouseEvent, conversation: Conversation) => void; // 右键会话行，弹置顶/免打扰菜单
}

export const ConversationList: React.FC<ConversationListProps> = ({
  conversations,
  friends,
  meId,
  activeId,
  loading,
  keyword,
  typing,
  onKeywordChange,
  onOpen,
  onNewChat,
  onContextMenu,
}) => (
  <div className="relative flex min-h-0 flex-1 flex-col">
    {/* 搜索：扁平冷白微灰底，对齐 Studio 侧栏输入框 */}
    <div className="relative px-2.5 pb-2">
      <Search
        className="pointer-events-none absolute left-5 top-1/2 h-3 w-3 -translate-y-1/2 text-[#8892a0]"
        aria-hidden="true"
      />
      <input
        value={keyword}
        onChange={(e) => onKeywordChange(e.target.value)}
        placeholder="搜索会话..."
        aria-label="搜索会话"
        className="h-7 w-full rounded-md bg-black/[0.045] pl-7 pr-2.5 text-[12px] text-[#1a1f26] placeholder:text-[#8892a0] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#3d6ea8]/40"
      />
    </div>

    {/* 计数标头：对齐 Studio 左栏计数与新建入口 */}
    <div className="flex items-center justify-between px-3 pb-1">
      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8892a0]">
        {conversations.length} · 会话
      </span>
      <button
        type="button"
        onClick={onNewChat}
        aria-label="新建聊天"
        title="新建聊天"
        className="grid min-h-6 min-w-6 place-items-center rounded text-[12px] text-[#8892a0] transition-colors hover:bg-black/[0.05] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3d6ea8]"
      >
        ＋
      </button>
    </div>

    {loading ? (
      /* 骨架屏：对齐 48px 紧凑行与 28px 头像 */
      <div className="space-y-0.5 px-1 pt-1">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex h-[48px] items-center gap-2.5 px-2.5">
            <div className="h-7 w-7 shrink-0 animate-pulse rounded-full bg-black/[0.06]" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="h-2.5 w-1/3 animate-pulse rounded bg-black/[0.06]" />
              <div className="h-2 w-3/4 animate-pulse rounded bg-black/[0.045]" />
            </div>
          </div>
        ))}
      </div>
    ) : (
      <VirtualList
        count={conversations.length}
        rowHeight={ROW_HEIGHT}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2"
        data-testid="chat-conversation-list"
        empty={
          <div className="px-4 py-10 text-center">
            <p className="text-[12px] text-[#8892a0]">
              {keyword ? '没有匹配的会话' : '还没有会话'}
            </p>
            {!keyword && (
              <button
                type="button"
                onClick={onNewChat}
                className="mt-2 rounded px-2 py-1 text-[12px] font-medium text-[#3d6ea8] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8]"
              >
                开始第一次聊天
              </button>
            )}
          </div>
        }
        renderRow={(index) => {
          const conversation = conversations[index];
          const title = conversationTitle(conversation, friends, meId);
          const peer = conversationPeer(conversation, friends, meId);
          const active = conversation.id === activeId;
          const typingUserIds = typing[conversation.id] ?? [];
          const typingName = typingUserIds.length
            ? friends.find((f) => f.id === typingUserIds[0])?.name
            : undefined;

          return (
            <button
              type="button"
              onClick={() => onOpen(conversation.id)}
              onContextMenu={(e) => onContextMenu(e, conversation)}
              data-conversation-row={conversation.id}
              aria-current={active ? 'true' : undefined}
              className={`relative flex h-full w-full items-center gap-2.5 px-3 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#3d6ea8] ${
                active ? 'bg-[#e9f1fb]/80' : 'hover:bg-black/[0.035]'
              }`}
            >
              {active && (
                <span
                  className="absolute bottom-1.5 left-0 top-1.5 w-[2px] rounded-r bg-[#3d6ea8]"
                  aria-hidden="true"
                />
              )}

              <Avatar
                id={peer?.id ?? conversation.id}
                name={title}
                size="sm"
                presence={peer?.presence}
                group={conversation.kind === 'group'}
                fill={peerAvatarClass(peer?.id ?? conversation.id)}
              />

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  {conversation.pinned && (
                    <Pin className="h-3 w-3 shrink-0 text-[#8892a0]" aria-hidden="true" />
                  )}
                  <span className="truncate text-[12.5px] font-medium text-[#1a1f26]">
                    {title}
                  </span>
                  {conversation.muted && (
                    <VolumeX
                      className="h-3 w-3 shrink-0 text-[#8892a0]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="ml-auto shrink-0 font-mono text-[10px] text-[#8892a0]">
                    {conversation.lastMessage
                      ? formatListTime(conversation.lastMessage.createdAt)
                      : ''}
                  </span>
                </div>

                <div className="mt-0.5 flex items-center gap-1.5">
                  {typingName ? (
                    <span className="truncate text-[11.5px] text-[#3d6ea8]">
                      {conversation.kind === 'group' ? `${typingName} 正在输入…` : '正在输入…'}
                    </span>
                  ) : (
                    <span
                      className={`truncate text-[11.5px] ${
                        active ? 'text-[#4a5462]' : 'text-[#8892a0]'
                      }`}
                    >
                      {messagePreview(conversation.lastMessage, meId)}
                    </span>
                  )}

                  {conversation.unread > 0 &&
                    (conversation.muted ? (
                      /* 免打扰：只留一个弱灰点 */
                      <span
                        className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-[#8892a0]"
                        aria-label="有未读消息（已免打扰）"
                      />
                    ) : (
                      <span
                        className="ml-auto flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded-full bg-[#3d6ea8] px-1 font-mono text-[10px] font-medium text-white"
                      >
                        {conversation.unread > 99 ? '99+' : conversation.unread}
                      </span>
                    ))}
                </div>
              </div>
            </button>
          );
        }}
      />
    )}
  </div>
);
