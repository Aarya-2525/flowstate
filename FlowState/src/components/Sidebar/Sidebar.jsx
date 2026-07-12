import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import Icon from '../Icon/Icon';
import { SIDEBAR_DATA } from '../../data/demoData';
import styles from './Sidebar.module.css';

const FILE_TYPE_COLORS = {
  jsx: '#ff6a00',
  js:  '#ffcc00',
  css: '#ff9a00',
  md:  '#ff3b1f',
  json:'#ffaa33',
};

const TABS = [
  { key: 'notes',     label: 'Notes',     icon: 'note' },
  { key: 'bookmarks', label: 'Bookmarks', icon: 'bookmark' },
  { key: 'files',     label: 'Files',     icon: 'folder' },
  { key: 'history',   label: 'History',   icon: 'history' },
];

// ── Sub-lists ────────────────────────────────────────

function NoteItem({ item }) {
  return (
    <motion.button
      className={styles.item}
      whileHover={{ x: 3 }}
      transition={{ duration: 0.15 }}
    >
      <div className={styles.itemHeader}>
        <span className={styles.itemTitle}>{item.title}</span>
        {item.pinned && (
          <span className={styles.pinBadge}>
            <Icon name="pin" size={10} />
          </span>
        )}
      </div>
      <p className={styles.itemPreview}>{item.preview}</p>
      <span className={styles.itemTime}>{item.time}</span>
    </motion.button>
  );
}

function BookmarkItem({ item }) {
  return (
    <motion.button
      className={styles.item}
      whileHover={{ x: 3 }}
      transition={{ duration: 0.15 }}
    >
      <div className={styles.itemHeader}>
        <span className={styles.faviconWrap}>
          <Icon name="globe" size={11} />
        </span>
        <span className={styles.itemTitle}>{item.title}</span>
      </div>
      <div className={styles.bookmarkMeta}>
        <span className={styles.itemUrl}>{item.url}</span>
        <span className={styles.sourceBadge}>{item.source}</span>
      </div>
      <span className={styles.itemTime}>{item.time}</span>
    </motion.button>
  );
}

function FileItem({ item }) {
  const color = FILE_TYPE_COLORS[item.type] || '#ff6a00';
  return (
    <motion.button
      className={styles.item}
      whileHover={{ x: 3 }}
      transition={{ duration: 0.15 }}
    >
      <div className={styles.itemHeader}>
        <span className={styles.fileType} style={{ color, borderColor: `${color}30` }}>
          .{item.type}
        </span>
        <span className={styles.itemTitle}>{item.title}</span>
      </div>
      <div className={styles.fileMeta}>
        <Icon name="folder" size={11} color="rgba(255,160,80,0.4)" />
        <span className={styles.filePath}>{item.path}</span>
      </div>
      <span className={styles.itemTime}>{item.time}</span>
    </motion.button>
  );
}

function HistoryItem({ item, onReuse }) {
  return (
    <motion.button
      className={`${styles.item} ${styles.historyItem}`}
      onClick={() => onReuse(item.prompt)}
      whileHover={{ x: 3 }}
      transition={{ duration: 0.15 }}
    >
      <div className={styles.itemHeader}>
        <Icon name="history" size={12} color="rgba(255,150,60,0.5)" />
        <span className={styles.itemTitle}>{item.prompt}</span>
      </div>
      <span className={styles.itemTime}>{item.time}</span>
    </motion.button>
  );
}

// ── Main Sidebar ──────────────────────────────────────

export default function Sidebar({ isOpen, onToggle, onReusePrompt }) {
  const [activeTab, setActiveTab] = useState('notes');

  const renderContent = () => {
    switch (activeTab) {
      case 'notes':
        return SIDEBAR_DATA.notes.map(item => <NoteItem key={item.id} item={item} />);
      case 'bookmarks':
        return SIDEBAR_DATA.bookmarks.map(item => <BookmarkItem key={item.id} item={item} />);
      case 'files':
        return SIDEBAR_DATA.files.map(item => <FileItem key={item.id} item={item} />);
      case 'history':
        return SIDEBAR_DATA.history.map(item => (
          <HistoryItem key={item.id} item={item} onReuse={onReusePrompt} />
        ));
      default:
        return null;
    }
  };

  const activeTabData = TABS.find(t => t.key === activeTab);

  return (
    <>
      {/* Toggle button — always visible */}
      <motion.button
        id="sidebar-toggle-btn"
        className={`${styles.toggleBtn} ${isOpen ? styles.toggleBtnOpen : ''}`}
        onClick={onToggle}
        title={isOpen ? 'Close sidebar' : 'Open references'}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.93 }}
        animate={{ left: isOpen ? 'calc(var(--sidebar-width) + 12px)' : '12px' }}
        transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
      >
        <Icon name="sidebar" size={16} />
      </motion.button>

      {/* Sidebar panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.aside
            id="references-sidebar"
            className={styles.sidebar}
            initial={{ x: '-100%', opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '-100%', opacity: 0 }}
            transition={{ duration: 0.38, ease: [0.23, 1, 0.32, 1] }}
          >
            {/* Sidebar shimmer */}
            <div className={styles.sidebarShimmer} />

            {/* Header */}
            <div className={styles.header}>
              <div className={styles.headerBrand}>
                <span className={styles.headerDot} />
                <span className={styles.headerTitle}>References</span>
              </div>
              <span className={styles.headerCount}>
                {SIDEBAR_DATA[activeTab]?.length ?? 0}
              </span>
            </div>

            {/* Tab bar */}
            <div className={styles.tabBar} role="tablist">
              {TABS.map(tab => (
                <button
                  key={tab.key}
                  id={`sidebar-tab-${tab.key}`}
                  role="tab"
                  aria-selected={activeTab === tab.key}
                  className={`${styles.tab} ${activeTab === tab.key ? styles.tabActive : ''}`}
                  onClick={() => setActiveTab(tab.key)}
                  title={tab.label}
                >
                  <Icon name={tab.icon} size={14} />
                  <span>{tab.label}</span>
                  {activeTab === tab.key && (
                    <motion.div
                      className={styles.tabIndicator}
                      layoutId="tab-indicator"
                      transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
                    />
                  )}
                </button>
              ))}
            </div>

            {/* Section heading */}
            <div className={styles.sectionLabel}>
              <Icon name={activeTabData?.icon} size={12} color="rgba(255,150,60,0.6)" />
              <span>{activeTabData?.label}</span>
            </div>

            {/* Items list */}
            <div className={styles.itemList}>
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22 }}
                  className={styles.itemsInner}
                >
                  {renderContent()}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Footer */}
            <div className={styles.footer}>
              <Icon name="sparkle" size={12} color="rgba(255,150,60,0.4)" />
              <span>FlowState References</span>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
