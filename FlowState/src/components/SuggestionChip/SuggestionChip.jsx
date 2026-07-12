import { motion } from 'motion/react';
import Icon from '../Icon/Icon';
import styles from './SuggestionChip.module.css';

export default function SuggestionChip({ suggestion, onClick, index }) {
  return (
    <motion.button
      id={`suggestion-chip-${suggestion.id}`}
      className={styles.chip}
      onClick={() => onClick(suggestion)}
      initial={{ opacity: 0, y: 16, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        delay: 0.4 + index * 0.1,
        duration: 0.5,
        ease: [0.23, 1, 0.32, 1],
      }}
      whileHover={{ scale: 1.02, y: -2 }}
      whileTap={{ scale: 0.97 }}
      style={{ '--chip-color': suggestion.color }}
    >
      <span className={styles.iconWrap} style={{ '--glow': suggestion.color }}>
        <Icon name={suggestion.iconKey} size={15} color={suggestion.color} strokeWidth={1.7} />
      </span>
      <span className={styles.text}>
        <span className={styles.label}>{suggestion.label}</span>
        <span className={styles.desc}>{suggestion.description}</span>
      </span>
      <span className={styles.arrow}>
        <Icon name="chevron-right" size={14} color="rgba(255,160,80,0.35)" />
      </span>
    </motion.button>
  );
}
