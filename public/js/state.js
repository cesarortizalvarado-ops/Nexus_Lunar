const now = new Date();

export const state = {
  currentView: 'dashboard',
  dashboardSection: 'all',
  habitsMoodDays: 30,
  selectedHeatmapDate: null,
  selectedCalendarDate: null,
  planSubMode: 'week',
  weekViewStart: null,
  weekDraft: null,
  weekEditItem: null,
  weekLayerDate: null,
  weekNightResult: null,
  areasSubTab: 'finance',
  spaceTabs: {
    finance: 'progress',
    health: 'progress',
    nutrition: 'progress',
    mental: 'progress',
    growth: 'progress',
    learning: 'progress',
    home_logistics: 'progress',
    creative: 'progress',
    career: 'progress',
    social: 'progress',
    family_care: 'progress',
    fiscal: 'progress',
  },
  enabledSpaces: (() => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('nexus_enabled_spaces') : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        // C4: los espacios nuevos se muestran una vez; luego tú decides en Ajustes
        if (Array.isArray(parsed)) {
          if (localStorage.getItem('nexus_spaces_c4') !== '1') {
            localStorage.setItem('nexus_spaces_c4', '1');
            const merged = [...new Set([...parsed, 'family_care', 'fiscal'])];
            localStorage.setItem('nexus_enabled_spaces', JSON.stringify(merged));
            return merged;
          }
          return parsed;
        }
      }
    } catch {
      // Ignorar localStorage inválido
    }
    return ['learning', 'creative', 'home_logistics', 'career', 'social', 'family_care', 'fiscal'];
  })(),
  weekStartDay: (() => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('nexus_week_start_day') : null;
      if (raw === '0' || raw === '1') return Number(raw);
    } catch {
      // Ignorar localStorage inválido
    }
    return 1;
  })(),
  systemTab: 'ai',
  purgePreview: null,
  lastCrisisAlert: null,
  inboxItems: [],
  morningReview: [],
  receipts: [],
  aiActionsLog: [],
  aiPermissions: null,
  aiQueue: [],
  modelRouter: null,
  globalSearchQuery: '',
  globalSearchResults: null,
  showMoodForm: false,
  autoCollapsedSidebarForPlan: false,
  domainRecords: {},
  openedSpaceLibraryId: null,
  financeTypeFilter: '',
  editingGoalId: null,
  editingProjectId: null,
  editingTaskId: null,
  health: null,
  catalog: null,
  storageHealth: null,
  modules: [],
  snapshot: null,
  chatWeekDraft: null, // H-30: borrador pedido desde el chat

  // Dashboards y calendario
  dashHabitsMood: null,
  dashProjectsGoals: null,
  dashCalendar: null,
  calendarYear: now.getFullYear(),
  calendarMonth: now.getMonth() + 1,

  // Bienestar
  importantDates: [],
  moods: [],

  // Áreas y bibliotecas
  goals: [],
  projects: [],
  tasks: [],
  habits: [],
  routines: [],
  financeSummary: null,
  financeAccounts: [],
  financeTransactions: [],
  inventoryProducts: [],
  inventoryStock: [],
  libraries: [],
  libraryDocuments: [],
  selectedLibraryId: '',

  // Sistema e IA local
  backups: [],
  seedResult: null,
  doctorReport: null,
  readiness: null,
  productivity: null,
  voiceCapabilities: null,
  syncBundlePreview: null,
  knowledgeFormats: ['MARKDOWN', 'JSON', 'CSV', 'XLSX'],
  planValidationBlocked: false,
  chatEnterToSend: typeof localStorage !== 'undefined' ? localStorage.getItem('nexus_chat_enter_to_send') !== 'false' : true,
  aiConfig: null,
  ollamaModels: null,
  ollamaLoaded: { available: false, loadedModels: [] },
  vramUnloading: false,
  ollamaProcess: { running: false, managedByApp: false, busy: false, modelsCount: 0 },
  mcpTools: [],

  // Editores temporales en Espacios
  draftEmployments: null,
  draftCommitments: null,

  // Chat persistente, voz y cola segura de propuestas
  conversations: [],
  activeConversationId: null,
  chatMessages: [],
  copilotQueue: [],
  copilotRejected: [],
  copilotMode: 'deterministic_local',
  copilotSending: false,
  ttsEnabled: false,
  speakingMessageId: null,
  voiceState: 'idle',
  voiceClip: null,
};
