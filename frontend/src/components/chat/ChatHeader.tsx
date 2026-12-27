import React, { useRef, useState } from 'react';
import {
  Menu,
  MoreVertical,
  PanelLeftOpen,
  Pin,
  PinOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Conversation, Friend } from '@/types/chat';
import { conversationPeer, conversationTitle } from '@/stores/useChatStore';
import { ContextMenu } from '@/components/ContextMenu';

/**
 * 会话头部（对齐 Studio 文档模块 40px 面包屑顶栏）。
 *
 * 与工作台顶栏保持同高（h-10 / 40px）、同字号（12.5px 面包屑 + 10.5px 等宽状态），
 * 单聊标题点击可查看对方主页；侧栏收起后在此处显示 PanelLeftOpen 展开按钮。
 */

interface ChatHeaderProps {
  conversation: Conversation; // 当前会话；决定标题、头像与副标题
  friends: Friend[]; // 好友表；反查对方名字与在线状态
  meId: string; // 当前用户 id；推导标题时排除自己
  /** 正在输入的人名，非空时优先于在线状态显示 */
  typingName?: string;
  /** 宽屏下左侧会话栏是否已收起 */
  leftCollapsed?: boolean;
  /** 宽屏下点击展开左侧会话栏 */
  onExpandLeft?: () => void;
  /** 窄屏下打开会话列表抽屉；不传则不渲染 */
  onBack?: () => void;
  onTogglePin: () => void; // 菜单里的「置顶 / 取消置顶」
  onToggleMute: () => void; // 菜单里的「免打扰 / 取消免打扰」
  /** 点标题看主页；群聊没有单一主页，不传 */
  onOpenProfile?: (userId: string, name: string, at: { x: number; y: number }) => void;
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  conversation,
  friends,
  meId,
  typingName,
  leftCollapsed = false,
  onExpandLeft,
  onBack,
  onTogglePin,
  onToggleMute,
  onOpenProfile,
}) => {
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);

  const isGroup = conversation.kind === 'group';
  const title = conversationTitle(conversation, friends, meId);
  const peer = conversationPeer(conversation, friends, meId);

  const members = conversation.memberIds
    .map((id) => friends.find((f) => f.id === id))
    .filter((f): f is Friend => !!f);

  const subtitle = typingName
    ? isGroup
      ? `${typingName} 正在输入…`
      : '正在输入…'
    : isGroup
      ? `${members
          .slice(0, 3)
          .map((m) => m.name)
          .join('、')}${members.length > 3 ? ` 等 ${members.length} 人` : ''}`
      : peer?.presence === 'online'
        ? '在线'
        : peer?.presence === 'away'
          ? '离开'
          : '离线';

  const presenceDotClass =
    peer?.presence === 'online'
      ? 'bg-emerald-500'
      : peer?.presence === 'away'
        ? 'bg-amber-400'
        : 'bg-[#cbd5e1]';

  return (
    <header className="flex h-10 shrink-0 items-center gap-2 border-b border-[#e7ecf2] bg-white px-3.5">
      {leftCollapsed && onExpandLeft && (
        <button
          type="button"
          onClick={onExpandLeft}
          aria-label="展开侧栏"
          title="展开侧栏"
          aria-expanded={false}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[#4a5462] transition-colors hover:bg-black/[0.05] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8]"
        >
          <PanelLeftOpen size={15} aria-hidden="true" />
        </button>
      )}

      {onBack && (
        <button
          type="button"
          onClick={onBack}
          aria-label="打开会话列表"
          title="打开会话列表"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[#4a5462] transition-colors hover:bg-black/[0.05] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8] md:hidden"
        >
          <Menu size={15} aria-hidden="true" />
        </button>
      )}

      <span className="shrink-0 text-[12.5px] text-[#8892a0]">聊天</span>
      <span className="shrink-0 text-[#8892a0] opacity-45" aria-hidden="true">
        /
      </span>

      <h2 className="min-w-0 truncate text-[12.5px] font-medium text-[#1a1f26]">
        {onOpenProfile && !isGroup && peer ? (
          <button
            type="button"
            aria-label={`查看 ${title} 的主页`}
            title={`查看 ${title} 的主页`}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              onOpenProfile(peer.id, title, { x: r.left + r.width / 2, y: r.bottom + 4 });
            }}
            className="max-w-full truncate rounded px-1 py-0.5 text-left transition-colors hover:bg-black/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8]"
          >
            {title}
          </button>
        ) : (
          title
        )}
      </h2>

      {conversation.muted && (
        <VolumeX
          className="h-3 w-3 shrink-0 text-[#8892a0]"
          aria-label="免打扰"
        />
      )}

      <div className="ml-1 flex min-w-0 items-center gap-1.5">
        {!isGroup && !typingName && (
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${presenceDotClass}`}
            aria-hidden="true"
          />
        )}
        <span
          className={`truncate font-mono text-[10.5px] ${
            typingName ? 'text-[#3d6ea8]' : 'text-[#8892a0]'
          }`}
        >
          {subtitle}
        </span>
      </div>

      <span className="flex-1" />

      <button
        ref={moreButtonRef}
        type="button"
        aria-label="会话设置"
        title="会话设置"
        aria-haspopup="menu"
        aria-expanded={!!menuAt}
        onClick={() => {
          const rect = moreButtonRef.current?.getBoundingClientRect();
          setMenuAt(rect ? { x: rect.right - 184, y: rect.bottom + 6 } : { x: 0, y: 0 });
        }}
        className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[#8892a0] transition-colors hover:bg-black/[0.05] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8]"
      >
        <MoreVertical className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <ContextMenu
        open={!!menuAt}
        x={menuAt?.x ?? 0}
        y={menuAt?.y ?? 0}
        onClose={() => setMenuAt(null)}
        items={[
          {
            id: 'pin',
            label: conversation.pinned ? '取消置顶' : '置顶会话',
            icon: conversation.pinned ? PinOff : Pin,
            onSelect: onTogglePin,
          },
          {
            id: 'mute',
            label: conversation.muted ? '取消免打扰' : '开启免打扰',
            icon: conversation.muted ? Volume2 : VolumeX,
            onSelect: onToggleMute,
          },
        ]}
      />
    </header>
  );
};
