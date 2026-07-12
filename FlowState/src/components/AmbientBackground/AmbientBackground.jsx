import { motion } from 'motion/react';
import styles from './AmbientBackground.module.css';

export default function AmbientBackground() {
  return (
    <div className={styles.container} aria-hidden="true">
      {/* Primary gradient orbs */}
      <motion.div
        className={`${styles.orb} ${styles.orb1}`}
        animate={{
          scale: [1, 1.15, 1],
          x: [0, 30, 0],
          y: [0, -20, 0],
        }}
        transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className={`${styles.orb} ${styles.orb2}`}
        animate={{
          scale: [1, 1.2, 1],
          x: [0, -40, 0],
          y: [0, 30, 0],
        }}
        transition={{ duration: 15, repeat: Infinity, ease: 'easeInOut', delay: 2 }}
      />
      <motion.div
        className={`${styles.orb} ${styles.orb3}`}
        animate={{
          scale: [1, 1.1, 1],
          x: [0, 20, 0],
          y: [0, 25, 0],
        }}
        transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut', delay: 4 }}
      />

      {/* Noise grain overlay */}
      <div className={styles.grain} />

      {/* Grid lines */}
      <div className={styles.grid} />
    </div>
  );
}
