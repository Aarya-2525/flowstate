import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import Icon from '../Icon/Icon';
import styles from './ChatInput.module.css';

export default function ChatInput({ onSubmit, isProcessing, currentPrompt, onClear }) {
  const [value, setValue] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const textareaRef = useRef(null);

  // When a suggestion is clicked, auto-fill the textbox
  useEffect(() => {
    if (currentPrompt) {
      setValue(currentPrompt);
      textareaRef.current?.focus();
    }
  }, [currentPrompt]);

  // Auto-resize textarea
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 160) + 'px';
  }, [value]);

  const handleSubmit = () => {
    if (!value.trim() || isProcessing) return;
    onSubmit(value.trim());
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleClear = () => {
    setValue('');
    onClear?.();
    textareaRef.current?.focus();
  };

  const hasValue = value.trim().length > 0;

  return (
    <motion.div
      id="chat-input-container"
      className={`${styles.container} ${isFocused ? styles.focused : ''}`}
      animate={{
        boxShadow: isFocused
          ? '0 0 0 1.5px rgba(10, 132, 255, 0.4), 0 24px 60px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.08)'
          : '0 8px 32px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.05)',
      }}
      transition={{ duration: 0.25 }}
    >
      {/* Top shimmer */}
      <div className={styles.shimmer} />

      {/* Textarea */}
      <div className={styles.inputRow}>
        <textarea
          ref={textareaRef}
          id="main-chat-input"
          className={styles.textarea}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          placeholder="Ask anything or choose a suggestion below..."
          rows={1}
          disabled={isProcessing}
        />
      </div>

      {/* Bottom action bar */}
      <div className={styles.actionBar}>
        <div className={styles.leftActions}>
          <button id="attach-btn" className={styles.iconBtn} title="Attach file">
            <Icon name="paperclip" size={15} />
          </button>
          <button id="mic-btn" className={styles.iconBtn} title="Voice input">
            <Icon name="mic" size={15} />
          </button>
        </div>

        <div className={styles.rightActions}>
          <AnimatePresence>
            {hasValue && !isProcessing && (
              <motion.button
                id="clear-input-btn"
                className={styles.clearBtn}
                onClick={handleClear}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ duration: 0.15 }}
                title="Clear"
              >
                Clear
              </motion.button>
            )}
          </AnimatePresence>

          <motion.button
            id="send-btn"
            className={`${styles.sendBtn} ${hasValue && !isProcessing ? styles.sendBtnActive : ''}`}
            onClick={handleSubmit}
            disabled={!hasValue || isProcessing}
            whileTap={hasValue && !isProcessing ? { scale: 0.93 } : {}}
            title="Send (Enter)"
          >
            <AnimatePresence mode="wait">
              {isProcessing ? (
                <motion.span
                  key="loading"
                  className={styles.spinner}
                  initial={{ opacity: 0, rotate: 0 }}
                  animate={{ opacity: 1, rotate: 360 }}
                  exit={{ opacity: 0 }}
                  transition={{ rotate: { duration: 0.8, repeat: Infinity, ease: 'linear' } }}
                >
                  <Icon name="loader" size={16} strokeWidth={2.2} />
                </motion.span>
              ) : (
                <motion.span
                  key="send"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                >
                  <Icon name="send" size={15} strokeWidth={2.2} />
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
}
