import { useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import AmbientBackground from './components/AmbientBackground/AmbientBackground';
import ChatInput from './components/ChatInput/ChatInput';
import SuggestionChip from './components/SuggestionChip/SuggestionChip';
import ResponsePanel from './components/ResponsePanel/ResponsePanel';
import { SUGGESTIONS, AI_RESPONSES, TYPING_DELAY_MS, RESPONSE_DELAY_MS } from './data/demoData';
import styles from './App.module.css';

export default function App() {
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentPrompt, setCurrentPrompt] = useState('');
  const [activeResponse, setActiveResponse] = useState(null);
  const [activeSuggestion, setActiveSuggestion] = useState(null);
  const [showResponse, setShowResponse] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('');
  const responsePanelRef = useRef(null);

  const handleSuggestionClick = useCallback((suggestion) => {
    setCurrentPrompt(suggestion.prompt);
  }, []);

  const handleSubmit = useCallback(async (prompt) => {
    setIsProcessing(true);
    setShowResponse(false);
    setActiveResponse(null);

    // Find matching suggestion
    const matched = SUGGESTIONS.find(
      (s) => s.prompt.toLowerCase() === prompt.toLowerCase()
    );

    if (matched) {
      setActiveSuggestion(matched);
      setProcessingLabel(`${matched.label}...`);
    } else {
      setProcessingLabel('Processing your request...');
      setActiveSuggestion(SUGGESTIONS[0]);
    }

    await new Promise((r) => setTimeout(r, TYPING_DELAY_MS));

    const responseKey = matched?.id ?? 'report';
    setActiveResponse(AI_RESPONSES[responseKey]);
    
    await new Promise((r) => setTimeout(r, RESPONSE_DELAY_MS));
    
    setIsProcessing(false);
    setShowResponse(true);
    setCurrentPrompt('');

    // Scroll to response
    setTimeout(() => {
      responsePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 100);
  }, []);

  const handleClose = useCallback(() => {
    setShowResponse(false);
    setTimeout(() => {
      setActiveResponse(null);
      setActiveSuggestion(null);
    }, 400);
  }, []);

  const handleClear = useCallback(() => {
    setCurrentPrompt('');
  }, []);

  return (
    <div className={styles.app}>
      <AmbientBackground />

      <main className={styles.main}>
        {/* Logo / Brand */}
        <motion.div
          className={styles.brand}
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.23, 1, 0.32, 1] }}
        >
          <span className={styles.logoText}>FlowState</span>
        </motion.div>

        <hr className={styles.divider} />
        {/* Hero Text */}
        <motion.div
          className={styles.hero}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, duration: 0.7, ease: [0.23, 1, 0.32, 1] }}
        >
          <h1 className={styles.heroTitle}>
            Your AI co-pilot,{' '}
            <span className={styles.heroHighlight}>embedded in your workflow.</span>
          </h1>
          <p className={styles.heroSubtitle}>
            Think less, do more. FlowState anticipates your needs, generates instant outputs, and keeps you in flow.
          </p>
        </motion.div>

        {/* Plugin Card */}
        <motion.div
          id="plugin-card"
          className={styles.pluginCard}
          initial={{ opacity: 0, y: 30, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: 0.2, duration: 0.7, ease: [0.23, 1, 0.32, 1] }}
        >
          {/* Card shimmer */}
          <div className={styles.cardShimmer} />

          {/* Processing state overlay */}
          <AnimatePresence>
            {isProcessing && (
              <motion.div
                className={styles.processingOverlay}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <div className={styles.processingContent}>
                  <div className={styles.waveContainer} aria-label="Processing">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <motion.div
                        key={i}
                        className={styles.wave}
                        animate={{ scaleY: [0.4, 1.2, 0.4] }}
                        transition={{
                          duration: 0.8,
                          repeat: Infinity,
                          delay: i * 0.1,
                          ease: 'easeInOut',
                        }}
                      />
                    ))}
                  </div>
                  <span className={styles.processingLabel}>{processingLabel}</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Response Panel */}
          <div ref={responsePanelRef}>
            <ResponsePanel
              response={activeResponse}
              suggestion={activeSuggestion}
              isVisible={showResponse}
              onClose={handleClose}
            />
          </div>

          {/* Spacing between response and input */}
          <AnimatePresence>
            {showResponse && (
              <motion.div
                className={styles.responseSpacer}
                initial={{ height: 0 }}
                animate={{ height: 16 }}
                exit={{ height: 0 }}
                transition={{ duration: 0.3 }}
              />
            )}
          </AnimatePresence>

          {/* Chat Input */}
          <ChatInput
            onSubmit={handleSubmit}
            isProcessing={isProcessing}
            currentPrompt={currentPrompt}
            onClear={handleClear}
          />

          {/* Suggestion Chips */}
          <AnimatePresence>
            {!showResponse && (
              <motion.div
                className={styles.suggestions}
                initial={{ opacity: 1 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.3 }}
              >
                <motion.p
                  className={styles.suggestionsLabel}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.35, duration: 0.4 }}
                >
                  Try a demo →
                </motion.p>
                <div className={styles.chipGrid}>
                  {SUGGESTIONS.map((s, i) => (
                    <SuggestionChip
                      key={s.id}
                      suggestion={s}
                      index={i}
                      onClick={handleSuggestionClick}
                    />
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Try again button when response is shown */}
          <AnimatePresence>
            {showResponse && (
              <motion.button
                id="try-another-btn"
                className={styles.tryAgainBtn}
                onClick={handleClose}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ delay: 0.5, duration: 0.35 }}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
              >
                ← Try another suggestion
              </motion.button>
            )}
          </AnimatePresence>
        </motion.div>

        {/* Features Strip */}
        <motion.div
          className={styles.featuresStrip}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5, duration: 0.6, ease: [0.23, 1, 0.32, 1] }}
        >
          {[
            { text: 'Instant Output.' },
            { text: 'Context-Aware.' },
            { text: 'File Intelligence.'},
            { text: 'Privacy First.' },
          ].map((f, i) => (
            <motion.div
              key={i}
              className={styles.featureItem}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.55 + i * 0.08, duration: 0.4 }}
            >
              <span className={styles.featureIcon}>{f.icon}</span>
              <span className={styles.featureText}>{f.text}</span>
            </motion.div>
          ))}
        </motion.div>
      </main>
    </div>
  );
}
