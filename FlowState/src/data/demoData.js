// ============================================
// FlowState – Demo Data (Fiery Theme + Icons)
// ============================================

// SVG path strings used as icon keys; rendered via <Icon> component
export const SUGGESTIONS = [
  {
    id: 'report',
    iconKey: 'file-text',
    label: 'Generate a Structured Report',
    prompt: 'make a report on our project progress this week',
    color: '#ff6a00',
    gradient: 'linear-gradient(135deg, #ff3b1f 0%, #ff6a00 100%)',
    description: 'Convert raw notes into a polished report',
  },
  {
    id: 'summary',
    iconKey: 'search',
    label: 'Find Relevant Info',
    prompt: 'what have we done so far for the project?',
    color: '#ff9a00',
    gradient: 'linear-gradient(135deg, #ff6a00 0%, #ff9a00 100%)',
    description: 'Instant recall from project memory',
  },
  {
    id: 'schedule',
    iconKey: 'calendar',
    label: 'Smart Scheduling / Planning',
    prompt: 'plan what we should do in the next 5 days for this project',
    color: '#ffcc00',
    gradient: 'linear-gradient(135deg, #ff9a00 0%, #ffcc00 100%)',
    description: 'Auto-generate an optimized task plan',
  },
];

export const AI_RESPONSES = {
  report: {
    title: 'Weekly Progress Report',
    titleIconKey: 'file-text',
    sections: [
      {
        iconKey: 'circle-dot',
        heading: 'Overview',
        content: 'This week focused on building the foundational UI and preparing the AI integration pipeline. A functional demo interface has been developed to simulate user interaction and system flow.',
        type: 'paragraph',
      },
      {
        iconKey: 'check-circle',
        heading: 'Work Completed',
        type: 'bullets',
        items: [
          'Designed and implemented core UI components',
          'Built interactive input and output interface',
          'Established backend structure for API communication',
          'Created placeholder AI response system for demo',
        ],
      },
      {
        iconKey: 'loader',
        heading: 'Work In Progress',
        type: 'bullets',
        items: [
          'AI model integration and inference pipeline',
          'Data processing and input handling modules',
          'Real-time response optimization',
        ],
      },
      {
        iconKey: 'arrow-right-circle',
        heading: 'Next Steps',
        type: 'bullets',
        items: [
          'Connect frontend with AI backend',
          'Implement initial AI features',
          'Test complete workflow (input → AI → output)',
        ],
      },
      {
        iconKey: 'lightbulb',
        heading: 'Summary',
        content: 'The system is demo-ready at the UI level, with backend and AI integration actively under development.',
        type: 'paragraph',
      },
    ],
  },

  summary: {
    title: 'Quick Project Summary',
    titleIconKey: 'search',
    intro: "Here's what has been completed so far:",
    sections: [
      {
        iconKey: 'layers',
        heading: 'UI Development',
        type: 'bullets',
        items: [
          'Core interface and layout finalized',
          'Interactive textbox with response popup implemented',
        ],
      },
      {
        iconKey: 'cpu',
        heading: 'System Design',
        type: 'bullets',
        items: [
          'Workflow for AI integration defined',
          'Backend API structure planned',
        ],
      },
      {
        iconKey: 'monitor',
        heading: 'Demo Readiness',
        type: 'bullets',
        items: [
          'Functional UI prototype ready',
          'Placeholder AI responses integrated',
        ],
      },
      {
        iconKey: 'zap',
        heading: 'Suggested Next Action',
        type: 'actions',
        items: [
          'Generate a detailed report?',
          'Prepare a demo script?',
          'Start AI backend integration?',
        ],
      },
    ],
  },

  schedule: {
    title: 'Smart 5-Day Plan',
    titleIconKey: 'calendar',
    intro: "Here's an optimized plan to complete your next phase:",
    sections: [
      {
        iconKey: 'calendar',
        heading: 'Day 1–2: Backend Setup',
        type: 'bullets',
        items: [
          'Create API endpoints',
          'Connect frontend to backend',
          'Test request-response flow',
        ],
      },
      {
        iconKey: 'calendar',
        heading: 'Day 3: AI Integration',
        type: 'bullets',
        items: [
          'Integrate AI model / API',
          'Implement input → AI → output pipeline',
        ],
      },
      {
        iconKey: 'calendar',
        heading: 'Day 4: Refinement',
        type: 'bullets',
        items: [
          'Improve response formatting',
          'Add error handling',
          'Optimize UI interactions',
        ],
      },
      {
        iconKey: 'calendar',
        heading: 'Day 5: Testing & Demo Prep',
        type: 'bullets',
        items: [
          'Test full system flow',
          'Fix bugs and edge cases',
          'Prepare demo walkthrough',
        ],
      },
    ],
  },
};

// =====================
// Sidebar reference data
// =====================
export const SIDEBAR_DATA = {
  notes: [
    { id: 'n1', title: 'AI Integration Notes', preview: 'Pipeline design, API keys, model selection...', time: '2h ago', pinned: true },
    { id: 'n2', title: 'UI Component Checklist', preview: 'Sidebar ✓, Chatbox ✓, Response panel...', time: '5h ago', pinned: false },
    { id: 'n3', title: 'Backend Architecture', preview: 'FastAPI + Redis + PostgreSQL setup...', time: 'Yesterday', pinned: false },
    { id: 'n4', title: 'Demo Script Draft', preview: 'Opening line, flow walkthrough, Q&A...', time: '2d ago', pinned: false },
  ],
  bookmarks: [
    { id: 'b1', title: 'Framer Motion Docs', source: 'Chrome', url: 'motion.dev/docs', time: '1h ago', favicon: 'globe' },
    { id: 'b2', title: 'Vite Plugin React', source: 'Chrome', url: 'vitejs.dev', time: '3h ago', favicon: 'globe' },
    { id: 'b3', title: 'OpenAI API Reference', source: 'Arc', url: 'platform.openai.com', time: 'Yesterday', favicon: 'globe' },
    { id: 'b4', title: 'CSS backdrop-filter', source: 'Firefox', url: 'developer.mozilla.org', time: '2d ago', favicon: 'globe' },
    { id: 'b5', title: 'Lucide React Icons', source: 'Chrome', url: 'lucide.dev', time: '3d ago', favicon: 'globe' },
  ],
  files: [
    { id: 'f1', title: 'App.jsx', path: 'src/', type: 'jsx', time: 'Just now' },
    { id: 'f2', title: 'demoData.js', path: 'src/data/', type: 'js', time: '10m ago' },
    { id: 'f3', title: 'project_notes.md', path: 'docs/', type: 'md', time: '1h ago' },
    { id: 'f4', title: 'design_tokens.css', path: 'src/', type: 'css', time: '2h ago' },
    { id: 'f5', title: 'api_schema.json', path: 'backend/', type: 'json', time: '3h ago' },
  ],
  history: [
    { id: 'h1', prompt: 'Generate a weekly report', time: '2h ago' },
    { id: 'h2', prompt: 'Summarize meeting notes from Friday', time: '4h ago' },
    { id: 'h3', prompt: 'Plan the next sprint', time: 'Yesterday' },
    { id: 'h4', prompt: 'Write docs for the API endpoints', time: '2d ago' },
  ],
};

export const TYPING_DELAY_MS = 1200;
export const RESPONSE_DELAY_MS = 600;
