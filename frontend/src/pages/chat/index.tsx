import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Menu,
  MessageSquare,
  MessageSquarePlus,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  UserPlus,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useChatStore, visibleConversations } from '@/stores/useChatStore';
import { useCurrentUserId } from '@/lib/use-current-user';
import { ContextMenu, type ContextMenuItem } from '@/components/ContextMenu';
import { ConversationList } from '@/components/chat/ConversationList';
import { ChatHeader } from '@/components/chat/ChatHeader';
import { MessageList } from '@/components/chat/MessageList';
import { Composer } from '@/components/chat/Composer';
import { NewChatDialog } from '@/components/chat/NewChatDialog';
import { AddFriendDialog } from '@/components/chat/AddFriendDialog';
import type { Conversation } from '@/types/chat';

/**
 * 聊天页（对齐 Studio 文档模块架构与冷白视觉体系）。
 *
 * 与工作台共用同一条 44px 最左侧活动栏（工作台 / 聊天 / 设置），
 * 点击左侧「聊天」按钮即可展开，不再需要返回键；
 * 左栏支持 VS Code 式拖拽调宽与收起/展开，且不渲染底部状态栏，整屏占满 100dvh。
 */

const COLORS = {
  bg: '#fbfcfe',
  panel: '#ffffff',
  panel2: '#f5f8fb',
  ink: '#1a1f26',
  ink2: '#4a5462',
  ink3: '#8892a0',
  line: '#e7ecf2',
  line2: '#f0f4f8',
  accent: '#3d6ea8',
  accentSoft: '#e9f1fb',
  dark: '#2b2622',
};

const LEFT_MIN = 200;
const LEFT_MAX = 480;
const CENTER_MIN = 360;
const RAIL_W = 44;
const LEFT_DEFAULT = 268;

function readWidth(key: string, fallback: number, min: number, max: number): number {
  if (typeof window === 'undefined') return fallback;
  const raw = Number(window.localStorage.getItem(key));
  return Number.isFinite(raw) && raw >= min && raw <= max ? raw : fallback;
}

const ChatPage: React.FC = () => {
  const navigate = useNavigate();

  const meId = useChatStore((s) => s.meId);
  const friends = useChatStore((s) => s.friends);
  const conversations = useChatStore((s) => s.conversations);
  const messagesByConversation = useChatStore((s) => s.messagesByConversation);
  const activeId = useChatStore((s) => s.activeId);
  const keyword = useChatStore((s) => s.keyword);
  const listLoading = useChatStore((s) => s.listLoading);
  const messagesLoading = useChatStore((s) => s.messagesLoading);
  const typing = useChatStore((s) => s.typing);
  const drafts = useChatStore((s) => s.drafts);
  const upload = useChatStore((s) => s.upload);
  const error = useChatStore((s) => s.error);
  const notice = useChatStore((s) => s.notice);

  const init = useChatStore((s) => s.init);
  const dispose = useChatStore((s) => s.dispose);
  const setKeyword = useChatStore((s) => s.setKeyword);
  const setDraft = useChatStore((s) => s.setDraft);
  const openConversation = useChatStore((s) => s.openConversation);
  const send = useChatStore((s) => s.send);
  const attachAndSend = useChatStore((s) => s.attachAndSend);
  const retryMessage = useChatStore((s) => s.retryMessage);
  const startDirect = useChatStore((s) => s.startDirect);
  const startGroup = useChatStore((s) => s.startGroup);
  const togglePin = useChatStore((s) => s.togglePin);
  const toggleMute = useChatStore((s) => s.toggleMute);
  const clearError = useChatStore((s) => s.clearError);
  const clearNotice = useChatStore((s) => s.clearNotice);

  const currentUserId = useCurrentUserId();

  const shellRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startW: number } | null>(null);

  const [leftW, setLeftW] = useState(() =>
    readWidth('chat:left', LEFT_DEFAULT, LEFT_MIN, LEFT_MAX),
  );
  const [leftCollapsed, setLeftCollapsed] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.localStorage.getItem('chat:leftCollapsed') === '1',
  );
  const [dragging, setDragging] = useState(false);

  const [isNarrow, setIsNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches,
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [profileMenu, setProfileMenu] = useState<{
    userId: string;
    name: string;
    x: number;
    y: number;
  } | null>(null);
  const [showNewChat, setShowNewChat] = useState(false);
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    conversation: Conversation;
  } | null>(null);
  const [sending, setSending] = useState(false);

  const maxLeftForViewport = () => {
    const budget = window.innerWidth - RAIL_W - CENTER_MIN;
    return Math.max(LEFT_MIN, Math.min(LEFT_MAX, budget));
  };

  const onDragStart = (e: React.PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startW: leftW };
    setDragging(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  const onDragMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const raw = d.startW + (e.clientX - d.startX);
    const next = Math.round(Math.min(maxLeftForViewport(), Math.max(LEFT_MIN, raw)));
    shellRef.current?.style.setProperty('--left', `${next}px`);
  };

  const onDragEnd = () => {
    const d = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    if (!d) return;
    const raw = Number(
      shellRef.current?.style.getPropertyValue('--left').replace('px', ''),
    );
    if (!Number.isFinite(raw) || raw <= 0) return;
    setLeftW(raw);
    window.localStorage.setItem('chat:left', String(raw));
  };

  const resetWidth = () => {
    shellRef.current?.style.setProperty('--left', `${LEFT_DEFAULT}px`);
    setLeftW(LEFT_DEFAULT);
    window.localStorage.removeItem('chat:left');
  };

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const apply = () => {
      setIsNarrow(mq.matches);
      if (!mq.matches) setSidebarOpen(false);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    const onResize = () => {
      if (window.matchMedia('(max-width: 767px)').matches) return;
      const max = maxLeftForViewport();
      setLeftW((w) => (w > max ? max : w));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const toggleLeft = () => {
    setLeftCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem('chat:leftCollapsed', next ? '1' : '0');
      return next;
    });
  };

  // 初始化：拉好友与会话，并订阅实时事件
  useEffect(() => {
    if (!currentUserId) return;
    const isDesktop = window.matchMedia('(min-width: 768px)').matches;
    void init(currentUserId, { autoSelect: isDesktop });
    return () => dispose();
  }, [currentUserId, init, dispose]);

  const activeConversation = conversations.find((c) => c.id === activeId);

  const filtered = useMemo(
    () => visibleConversations(conversations, keyword, friends, meId),
    [conversations, keyword, friends, meId],
  );

  const activeMessages = useMemo(
    () => (activeId ? (messagesByConversation[activeId] ?? []) : []),
    [messagesByConversation, activeId],
  );

  const draft = activeId ? (drafts[activeId] ?? '') : '';

  const handleSend = async () => {
    if (!draft.trim() || sending) return;
    setSending(true);
    await send({ text: draft });
    setSending(false);
  };

  const handleOpen = (id: string) => {
    void openConversation(id);
    setSidebarOpen(false);
  };

  const menuItems: ContextMenuItem[] = menu
    ? [
        {
          id: 'pin',
          label: menu.conversation.pinned ? '取消置顶' : '置顶会话',
          onSelect: () => void togglePin(menu.conversation.id),
        },
        {
          id: 'mute',
          label: menu.conversation.muted ? '取消免打扰' : '开启免打扰',
          onSelect: () => void toggleMute(menu.conversation.id),
        },
        {
          id: 'open',
          label: '打开会话',
          group: 'nav',
          onSelect: () => handleOpen(menu.conversation.id),
        },
      ]
    : [];

  const narrowAsideVisible = !activeId || sidebarOpen;
  const asideInert = (!isNarrow && leftCollapsed) || (isNarrow && !narrowAsideVisible);

  return (
    <div
      ref={shellRef}
      data-testid="chat-root"
      className="relative grid h-[100dvh] w-full overflow-hidden"
      style={{
        background: COLORS.bg,
        color: COLORS.ink,
        ['--left' as string]: `${leftW}px`,
        gridTemplateColumns: isNarrow
          ? `${RAIL_W}px minmax(0,1fr)`
          : `${RAIL_W}px ${leftCollapsed ? '0px' : 'var(--left)'} minmax(${CENTER_MIN}px,1fr)`,
        gridTemplateRows: 'minmax(0,1fr)',
        transition: dragging
          ? 'none'
          : 'grid-template-columns 180ms cubic-bezier(.2,.7,.3,1)',
      }}
    >
      {/* 活动栏：工作台 / 聊天 / 设置（与 StudioPage 完全同构） */}
      <nav
        aria-label="主模块"
        className="relative z-40 flex flex-col items-center gap-0.5 border-r py-2.5"
        style={{ background: COLORS.panel2, borderColor: COLORS.line }}
      >
        <Link
          to="/"
          title="工作台"
          aria-label="工作台"
          className="grid h-[34px] w-[34px] place-items-center rounded-[9px] text-[#8892a0] transition-colors hover:bg-black/[0.05] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8]"
        >
          <Network size={17} aria-hidden="true" />
        </Link>

        <button
          type="button"
          title="聊天"
          aria-label="聊天"
          aria-current="page"
          onClick={() => {
            if (isNarrow) setSidebarOpen((v) => !v);
            else if (leftCollapsed) toggleLeft();
          }}
          className="relative grid h-[34px] w-[34px] place-items-center rounded-[9px] bg-black/[0.06] text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8]"
        >
          <span
            className="absolute bottom-2 -left-1.5 top-2 w-0.5 rounded bg-[#3d6ea8]"
            aria-hidden="true"
          />
          <MessageSquare size={17} aria-hidden="true" />
        </button>

        <span className="flex-1" />

        <Link
          to="/profile"
          title="设置"
          aria-label="设置"
          className="grid h-[34px] w-[34px] place-items-center rounded-[9px] text-[#8892a0] transition-colors hover:bg-black/[0.05] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8]"
        >
          <Settings size={17} aria-hidden="true" />
        </Link>
      </nav>

      {/* 左栏：会话列表（无返回键，可收起与拖拽调宽） */}
      <aside
        aria-label="会话列表"
        inert={asideInert || undefined}
        className={
          isNarrow
            ? `fixed inset-y-0 left-[44px] right-0 z-30 flex flex-col overflow-hidden border-r border-[#e7ecf2] bg-[#f5f8fb] transition-transform duration-200 motion-reduce:transition-none ${
                narrowAsideVisible
                  ? 'translate-x-0'
                  : 'invisible pointer-events-none -translate-x-full'
              }`
            : `flex min-h-0 flex-col overflow-hidden border-r border-[#e7ecf2] bg-[#f5f8fb] ${
                leftCollapsed ? 'border-r-0' : ''
              }`
        }
      >
        <div className="flex items-center gap-1.5 px-3 pb-2 pt-3">
          <span
            className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[6px]"
            style={{ background: COLORS.dark }}
            aria-hidden="true"
          >
            <span
              className="h-[6px] w-[6px] rounded-full"
              style={{ background: COLORS.panel }}
            />
          </span>
          <h1 className="text-[13px] font-semibold tracking-tight text-[#1a1f26]">
            聊天
          </h1>

          <div className="ml-auto flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setShowAddFriend(true)}
              aria-label="添加好友"
              title="添加好友"
              className="grid h-6 w-6 place-items-center rounded-md text-[#8892a0] transition-colors hover:bg-black/[0.06] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3d6ea8]"
            >
              <UserPlus size={13.5} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setShowNewChat(true)}
              aria-label="新建聊天"
              title="新建聊天"
              className="grid h-6 w-6 place-items-center rounded-md text-[#8892a0] transition-colors hover:bg-black/[0.06] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3d6ea8]"
            >
              <MessageSquarePlus size={13.5} aria-hidden="true" />
            </button>

            {!isNarrow && (
              <button
                type="button"
                aria-label="收起侧栏"
                title="收起侧栏"
                aria-expanded={!leftCollapsed}
                onClick={toggleLeft}
                className="grid h-6 w-6 place-items-center rounded-md text-[#8892a0] transition-colors hover:bg-black/[0.06] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3d6ea8]"
              >
                <PanelLeftClose size={14} aria-hidden="true" />
              </button>
            )}

            {isNarrow && activeId && (
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="返回当前会话"
                title="返回当前会话"
                className="grid h-6 w-6 place-items-center rounded-md text-[#8892a0] transition-colors hover:bg-black/[0.06] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3d6ea8]"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <ConversationList
          conversations={filtered}
          friends={friends}
          meId={meId}
          activeId={activeId}
          loading={listLoading}
          keyword={keyword}
          typing={typing}
          onKeywordChange={setKeyword}
          onOpen={handleOpen}
          onNewChat={() => setShowNewChat(true)}
          onContextMenu={(e, conversation) => {
            e.preventDefault();
            setMenu({ x: e.clientX, y: e.clientY, conversation });
          }}
        />
      </aside>

      {/* 右：会话主区 */}
      <main className="flex min-w-0 flex-col bg-white">
        {activeConversation ? (
          <>
            <ChatHeader
              conversation={activeConversation}
              friends={friends}
              meId={meId}
              typingName={
                (typing[activeConversation.id] ?? []).length > 0
                  ? friends.find((f) => f.id === typing[activeConversation.id][0])?.name
                  : undefined
              }
              leftCollapsed={!isNarrow && leftCollapsed}
              onExpandLeft={toggleLeft}
              onBack={() => setSidebarOpen(true)}
              onTogglePin={() => void togglePin(activeConversation.id)}
              onToggleMute={() => void toggleMute(activeConversation.id)}
              onOpenProfile={(userId, name, at) =>
                setProfileMenu({ userId, name, x: at.x, y: at.y })
              }
            />

            <MessageList
              conversation={activeConversation}
              messages={activeMessages}
              friends={friends}
              meId={meId}
              loading={messagesLoading}
              typingUserIds={typing[activeConversation.id] ?? []}
              onRetry={(id) => void retryMessage(id)}
              onOpenProfile={(userId, name, at) =>
                setProfileMenu({ userId, name, x: at.x, y: at.y })
              }
            />

            <ContextMenu
              open={profileMenu !== null}
              x={profileMenu?.x ?? 0}
              y={profileMenu?.y ?? 0}
              onClose={() => setProfileMenu(null)}
              items={
                profileMenu
                  ? [
                      {
                        id: 'profile',
                        label: `查看 ${profileMenu.name} 的主页`,
                        onSelect: () => {
                          navigate(
                            `/profile?u=${encodeURIComponent(profileMenu.userId)}`,
                          );
                          setProfileMenu(null);
                        },
                      },
                    ]
                  : []
              }
            />

            <Composer
              value={draft}
              onChange={(value) => setDraft(activeConversation.id, value)}
              onSubmit={() => void handleSend()}
              disabled={false}
              sending={sending}
              upload={upload}
              onAttachFile={(file) => void attachAndSend(file)}
            />
          </>
        ) : (
          <>
            <header className="flex h-10 shrink-0 items-center gap-2 border-b border-[#e7ecf2] bg-white px-3.5">
              {!isNarrow && leftCollapsed && (
                <button
                  type="button"
                  onClick={toggleLeft}
                  aria-label="展开侧栏"
                  title="展开侧栏"
                  aria-expanded={false}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[#4a5462] transition-colors hover:bg-black/[0.05] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8]"
                >
                  <PanelLeftOpen size={15} aria-hidden="true" />
                </button>
              )}
              {isNarrow && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  aria-label="打开会话列表"
                  title="打开会话列表"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[#4a5462] transition-colors hover:bg-black/[0.05] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8]"
                >
                  <Menu size={15} aria-hidden="true" />
                </button>
              )}
              <span className="shrink-0 text-[12.5px] text-[#8892a0]">聊天</span>
              <span className="shrink-0 text-[#8892a0] opacity-45" aria-hidden="true">
                /
              </span>
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-[#1a1f26]">
                未选择会话
              </span>
            </header>

            <div className="flex flex-1 flex-col items-center justify-center bg-white px-6 text-center">
              <div className="grid h-10 w-10 place-items-center rounded-[10px] border border-[#e7ecf2] bg-[#f5f8fb] text-[#3d6ea8]">
                <MessageSquarePlus className="h-[18px] w-[18px]" aria-hidden="true" />
              </div>
              <h2 className="mt-3 text-[14px] font-semibold tracking-tight text-[#1a1f26]">
                选择一个会话开始
              </h2>
              <p className="mt-1 max-w-xs text-[12px] leading-relaxed text-[#4a5462]">
                从左侧的会话列表里挑一个开始。
              </p>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewChat(true)}
                  className="h-[30px] rounded-[8px] bg-[#2b2622] px-3 text-[12px] font-medium text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8]"
                >
                  新建聊天
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddFriend(true)}
                  className="h-[30px] rounded-[8px] border border-[#e7ecf2] bg-white px-3 text-[12px] font-medium text-[#4a5462] transition-colors hover:bg-[#f5f8fb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d6ea8]"
                >
                  添加好友
                </button>
              </div>
            </div>
          </>
        )}
      </main>

      {/* 拖拽分隔线（对齐 StudioPage：4px 热区 + 石墨灰拖动高亮） */}
      {!isNarrow && !leftCollapsed && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="调整左侧会话栏宽度"
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
          onDoubleClick={resetWidth}
          className={`absolute inset-y-0 z-20 w-1 cursor-col-resize transition-colors ${
            dragging ? 'bg-[#4a5462]' : 'bg-transparent hover:bg-[#cfd7e0]'
          }`}
          style={{ left: `calc(${RAIL_W}px + var(--left) - 2px)` }}
        />
      )}

      {dragging && <div className="absolute inset-0 z-10 cursor-col-resize" />}

      {/* 浮层 */}
      <ContextMenu
        open={!!menu}
        x={menu?.x ?? 0}
        y={menu?.y ?? 0}
        items={menuItems}
        onClose={() => setMenu(null)}
      />

      <NewChatDialog
        open={showNewChat}
        friends={friends}
        onClose={() => setShowNewChat(false)}
        onStartDirect={(friendId) => void startDirect(friendId)}
        onStartGroup={(payload) => void startGroup(payload)}
      />

      <AddFriendDialog open={showAddFriend} onClose={() => setShowAddFriend(false)} />

      {/* 提示条：冷白风格，错误走 assertive，普通提示走 polite */}
      {(error || notice) && (
        <div
          role={error ? 'alert' : 'status'}
          aria-live={error ? 'assertive' : 'polite'}
          className={`fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-[8px] border bg-white px-3.5 py-2 text-[12px] shadow-md md:bottom-5 ${
            error
              ? 'border-red-200 text-red-600'
              : 'border-[#e7ecf2] text-[#1a1f26]'
          }`}
        >
          <span className="max-w-[70vw]">{error || notice}</span>
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => (error ? clearError() : clearNotice())}
            className="grid h-6 w-6 place-items-center rounded text-[#8892a0] transition-colors hover:bg-black/[0.05] hover:text-[#1a1f26] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3d6ea8]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
};

export default ChatPage;
