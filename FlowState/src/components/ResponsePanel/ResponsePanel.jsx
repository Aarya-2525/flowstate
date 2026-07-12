import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect } from 'react';
import Icon from '../Icon/Icon';
import styles from './ResponsePanel.module.css';

function SectionBlock({ section, sectionDelay, isVisible, accentColor }) {
  return (
    <motion.div
      className={styles.section}
      initial={{ opacity: 0, y: 10 }}
      animate={isVisible ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
      transition={{ delay: sectionDelay * 0.12, duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
    >
      <div className={styles.sectionHeader}>
        <span className={styles.sectionIcon}>
          <Icon name={section.iconKey} size={13} color={accentColor} strokeWidth={1.8} />
        </span>
        <h3 className={styles.sectionTitle}>{section.heading}</h3>
      </div>

      {section.type === 'paragraph' && (
        <motion.p
          className={styles.paragraph}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: sectionDelay * 0.12 + 0.1, duration: 0.5 }}
        >
          {section.content}
        </motion.p>
      )}

      {(section.type === 'bullets' || section.type === 'actions') && (
        <ul className={`${styles.list} ${section.type === 'actions' ? styles.actionList : ''}`}>
          {section.items.map((item, i) => (
            <motion.li
              key={i}
              className={`${styles.listItem} ${section.type === 'actions' ? styles.actionItem : ''}`}
              initial={{ opacity: 0, x: -8 }}
              animate={isVisible ? { opacity: 1, x: 0 } : {}}
              transition={{
                delay: sectionDelay * 0.12 + 0.15 + i * 0.06,
                duration: 0.35,
                ease: [0.23, 1, 0.32, 1],
              }}
            >
              {section.type === 'actions' ? (
                <span className={styles.actionText}>{item}</span>
              ) : (
                <>
                  <span className={styles.bullet} style={{ background: accentColor }} />
                  <span>{item}</span>
                </>
              )}
            </motion.li>
          ))}
        </ul>
      )}
    </motion.div>
  );
}

export default function ResponsePanel({ response, suggestion, isVisible, onClose }) {
  const [sectionsReady, setSectionsReady] = useState(false);
  const accentColor = suggestion?.color ?? '#ff6a00';

  useEffect(() => {
    if (isVisible) {
      setSectionsReady(false);
      const t = setTimeout(() => setSectionsReady(true), 350);
      return () => clearTimeout(t);
    }
  }, [isVisible, response]);

  if (!response || !suggestion) return null;

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          id="ai-response-panel"
          className={styles.panel}
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.97 }}
          transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
          style={{ '--accent': accentColor }}
        >
          {/* Shimmer bar */}
          <div className={styles.shimmerBar}>
            <motion.div
              className={styles.shimmerFill}
              style={{ background: suggestion.gradient }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.9, ease: [0.23, 1, 0.32, 1], delay: 0.1 }}
            />
          </div>

          {/* Header */}
          <div className={styles.header}>
            <div className={styles.headerLeft}>
              <div className={styles.aiDot}>
                <span className={styles.pulse} />
              </div>
              <span className={styles.aiLabel}>FlowState AI</span>
            </div>
            <button
              id="close-response-btn"
              className={styles.closeBtn}
              onClick={onClose}
              aria-label="Close response"
            >
              <Icon name="x" size={13} />
            </button>
          </div>

          {/* Content */}
          <div className={styles.content}>
            <motion.div
              className={styles.titleRow}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15, duration: 0.4 }}
            >
              <Icon name={response.titleIconKey} size={16} color={accentColor} strokeWidth={1.7} />
              <h2 className={styles.title}>{response.title}</h2>
            </motion.div>

            {response.intro && (
              <motion.p
                className={styles.intro}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.25, duration: 0.4 }}
              >
                {response.intro}
              </motion.p>
            )}

            <div className={styles.sections}>
              {sectionsReady && response.sections.map((section, i) => (
                <SectionBlock
                  key={i}
                  section={section}
                  sectionDelay={i + 1}
                  isVisible={sectionsReady}
                  accentColor={accentColor}
                />
              ))}
            </div>
          </div>

          {/* Footer */}
          <div className={styles.footer}>
            <span className={styles.footerText}>Generated by FlowState AI · Just now</span>
            <div className={styles.footerActions}>
              <button id="copy-response-btn" className={styles.footerBtn} title="Copy">
                <Icon name="copy" size={12} />
                Copy
              </button>
              <button id="export-response-btn" className={styles.footerBtn} title="Export">
                <Icon name="download" size={12} />
                Export
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
