// Dec 2 (Espresso Glass, Mise look only; Figma YEaa2NZIPbFqldCyUxrIEi, components 1108:127 "Espresso/Tab bar" and
// "Espresso/Tab item"; marketing file 72:302). On phones (< 700 px) a glass capsule floats 16 px in from the bottom and the
// sides with the five places people go most: Home, Book, Academy, Team Chat (with its unread count) and Tips. The active
// tab sits in a fig pill at 14 %. The top bar and its menu stay for everything else. Dec 4: every look under liquid glass
// gets it too, in its own paint (the active tab in its accent).
import { useEffect, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSession } from '../lib/session';
import { currentBrand, lookGlass } from '../lib/theme';
import { hasChat, useChatState } from '../chat/unread';
import { hasTips } from './Sidebar';

type Tab = { key: string; label: string; to: string; icon: ReactNode; on: (p: string) => boolean };
const icon = (d: ReactNode) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
/** The training side of the book (Academy): My Path, quizzes, the programs, their lessons and certificates. */
const ACADEMY = /^\/(my-path|quizzes|certificate|[a-z-]+-program)(\/|$)/;
const OTHER = /^\/(team-chat|tips)(\/|$)/;
export const TABS: Tab[] = [
  { key: 'home', label: 'Home', to: '/', on: (p) => p === '/', icon: icon(<><path d="M4 10.5 12 4l8 6.5" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></>) },
  { key: 'book', label: 'Book', to: '/food-matrix', on: (p) => p !== '/' && !ACADEMY.test(p) && !OTHER.test(p), icon: icon(<><path d="M12 6.5C10.4 5.3 8 4.8 4.5 5v13c3.5-.2 5.9.3 7.5 1.5 1.6-1.2 4-1.7 7.5-1.5V5C16 4.8 13.6 5.3 12 6.5Z" /><path d="M12 6.5v13" /></>) },
  { key: 'academy', label: 'Academy', to: '/my-path', on: (p) => ACADEMY.test(p), icon: icon(<><path d="M5 21V4" /><path d="M5 4.5h11.5l-2 3.5 2 3.5H5" /></>) },
  { key: 'chat', label: 'Team Chat', to: '/team-chat', on: (p) => /^\/team-chat(\/|$)/.test(p), icon: icon(<path d="M19.5 11.5a7.5 7.5 0 0 1-11 6.6L4 19.5l1.3-4.1a7.5 7.5 0 1 1 14.2-3.9Z" />) },
  { key: 'tips', label: 'Tips', to: '/tips', on: (p) => /^\/tips(\/|$)/.test(p), icon: icon(<><ellipse cx="12" cy="6.5" rx="7" ry="2.8" /><path d="M5 6.5v5c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-5" /><path d="M5 11.5v5c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-5" /></>) },
];

export function TabBar() {
  const { pathname } = useLocation();
  const { user } = useSession();
  const mise = currentBrand() === 'mise' || lookGlass(); // Dec 4: every look under liquid glass has it too (its own paint, styles.css .look-glass)
  const chat = hasChat(user);
  const { count: unread, mentions } = useChatState(mise && chat);
  // the page leaves room for the bar (styles.css body.has-tabbar), only while it's here
  useEffect(() => {
    if (!mise) return;
    document.body.classList.add('has-tabbar');
    return () => document.body.classList.remove('has-tabbar');
  }, [mise]);
  if (!mise || !user) return null;
  const tabs = TABS.filter((t) => (t.key !== 'chat' || chat) && (t.key !== 'tips' || hasTips(user)));
  return (
    <nav className="tabbar" aria-label="Main">
      {tabs.map((t) => {
        const on = t.on(pathname);
        const count = t.key === 'chat' && unread > 0 ? (mentions ? `@ ${mentions}` : unread > 99 ? '99+' : String(unread)) : null;
        return (
          <Link key={t.key} to={t.to} className={'tab' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined}
            aria-label={count ? `${t.label}, ${mentions ? `${mentions} ${mentions === 1 ? 'mention' : 'mentions'} of you, ` : ''}${unread} unread` : undefined}>
            <span className="tab-icon">{t.icon}{count && <span className={'tab-count' + (mentions ? ' at' : '')} aria-hidden="true">{count}</span>}</span>
            <span className="tab-label">{t.label === 'Team Chat' ? 'Chat' : t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
