"use strict";
/*
 * MCQ Tracker - Obsidian plugin (plain JS, desktop + mobile).
 * Works on notes that have a `question_id` property. All data lives in each
 * note's properties; the plugin's own data.json only stores settings, presets
 * and the running timer.
 *
 * This is the entry point. The plugin is written as small modules in src/ and
 * bundled into the single main.js that Obsidian loads by scripts/build.js.
 */
const { QuestionTrackerPlugin } = require("./plugin");
const { DEFAULT_SETTINGS } = require("./constants");
const { API_SYSTEM, buildReportMarkdown, cacheIssues, finalizeNote, groupIssues, noteIssues, parseNote } = require("./importer");
const { fmtDate, fmtDateTime } = require("./util");
const { adaptiveTargetRank, adaptiveWeight, cloneFilters, filterOptionCounts, filterOptions, findDuplicateIds, folderChain, folderLabel, hasFilters, indexOfficialIds, isDue, matchFilters, matchSets, officialIdOf, pickQuestion, renameFolderInSettings, renameFolderPath, weightOf } = require("./filters");
const { answerFromSection,
  answerSetFromSection,
  answerTrueFalseFromSection,
  applyAttempt, applySkip, extractRationale, fillDefaults, findAnswerKey, gradeAnswer, inferMode, parseSections, replaceMyNotes, setLastErrorType } = require("./notes");
const numericGrading = require("./numeric-grading");
const answerTypes = require("./answer-types");
const matching = require("./matching");
const mochiExport = require("./mochi-export");
const apkgExport = require("./apkg-export");
const learnkit = require("./learnkit");
const parameterized = require("./parameterized");
const fsrs = require("./fsrs");
const fsrsFit = require("./fsrs-fit");
const sm2 = require("./sm2");
const { OpenCodeClient, buildGeneralContext, buildTutorContext, friendlyError, modelFromString, partsToTurns } = require("./opencode-client");
const { PracticeView } = require("./practice-view");
const practiceKeys = require("./practice-keys");
const practiceFullscreen = require("./practice-fullscreen");
const practiceTools = require("./practice-tools");
const { API_PRESETS, ApiClient, apiTurns, friendlyApiError, LOCAL_REQUEST_TIMEOUT_MS, localProvider, REQUEST_TIMEOUT_MS } = require("./api-client");
const modelDiscovery = require("./model-discovery");
const reading = require("./reading");
const tagTimer = require("./tag-timer");
const tally = require("./tally");
const textTimer = require("./text-timer");
const { ChatPanel } = require("./chat-panel");
const documentCards = require("./document-cards");
const agentView = require("./agent-view");
const agentNote = require("./agent-note");
const quickAsk = require("./quick-ask");
const { QuickAskModal } = require("./quick-ask-modal");
const { QuickChatModal } = require("./quick-chat-modal");
const chatBookmarks = require("./chat-bookmarks");
const studyCommands = require("./study-commands");
const tutorPresets = require("./tutor-presets");
const aiContext = require("./ai-context");
const aiService = require("./ai-service");
const aiTools = require("./ai-tools");
const mathRendering = require("./math-rendering");
const smiles = require("./smiles");
const stemDiagrams = require("./stem-diagrams");
const noteContext = require("./note-context");
const aiWriteGuard = require("./ai-write-guard");
const cardWriteDiff = require("./card-write-diff");
const agentWriteGuard = require("./agent-write-guard");
const agentEditReview = require("./agent-edit-review");
const { AgentEditReviewModal } = require("./agent-edit-review-modal");
const { CalculationPreviewModal } = require("./calculation-preview-modal");
const secretKeys = require("./secret-keys");
const urlSafety = require("./url-safety");
const svgSafety = require("./svg-safety");
const fileExplorer = require("./file-explorer");
const history = require("./history");
const distractorQuality = require("./distractor-quality");
const testSections = require("./exam-sections");
const aiWrites = require("./ai-writes");
const weakSpot = require("./weak-spot");
const answerVerification = require("./answer-verification");
const computedVerification = require("./computed-verification");
const figures = require("./figures");
const calculator = require("./calculator");
const matrix = require("./matrix");
const complex = require("./complex");
const graphComplex = require("./graph-complex");
const geometry = require("./geometry");
const geometryPanel = require("./geometry-panel");
const fsrsTrain = require("./fsrs-train");
const mindmap = require("./mindmap");
const pdfDeepLink = require("./pdf-deep-link");
const pdfBacklinks = require("./pdf-backlinks");
const pdfLatex = require("./pdf-latex");
const graph3d = require("./graph-3d");
const graph3dPanel = require("./graph-3d-panel");
const graph3dExport = require("./graph-3d-export");
const audioTrace = require("./audio-trace");
const vectorField = require("./vector-field");
const vectorPanel = require("./vector-panel");
const { WeakSpotModal } = require("./weak-spot-modal");
const { QuickAddModal } = require("./quick-add-modal");
const quickAdd = require("./quick-add");
const quizClipboard = require("./quiz-clipboard");
const examBlock = require("./exam-block");
const quizMaker = require("./quiz-maker");
const satMath = require("./sat-math");
const sfcCards = require("./sfc-cards");
const cbtExam = require("./cbt-exam");
const cardArchive = require("./card-archive");
const studyNudge = require("./study-nudge");
const courseTemplates = require("./course-templates");
const schedulerFit = require("./scheduler-fit");
const studyMap = require("./study-map");
const vaultSearch = require("./vault-search");
const simpleFlashcards = require("./simple-flashcards");
const quizBlock = require("./quiz-block");
const studyTools = require("./study-tools");
const studyToolSettings = require("./study-tool-settings");
const settingsGlobal = require("./settings-global");
const readingLibrary = require("./reading-library");
const cornell = require("./cornell");
const intervalPreview = require("./interval-preview");
const cram = require("./cram");
const contextRetrieval = require("./context-retrieval");
const { StudyToolsView } = require("./study-tools-view");
const studyWorkspace = require("./study-workspace");
const timeBlocks = require("./time-blocks");
const calendarPlanner = require("./calendar-planner");
const citations = require("./citations");
const readAloud = require("./read-aloud");
const lectureCompiler = require("./lecture-compiler");
const courseHealth = require("./course-health");
const { CourseOverviewModal } = require("./course-overview-modal");
const audioBookmarks = require("./audio-bookmarks");
const feynmanAi = require("./feynman-ai");
const pdfAnnotationIndex = require("./pdf-annotation-index");
const vaultTaskIndex = require("./vault-task-index");
const taskTags = require("./task-tags");
const glossary = require("./glossary");
const wordnet = require("./wordnet");
const tableEditor = require("./table-editor");
const writingSessions = require("./writing-sessions");
const voiceMemo = require("./voice-memo");
const whisperRegistry = require("./whisper-registry");
const { StudyWorkspaceView } = require("./study-workspace-view");
const { TaskListView } = require("./task-list-view");
const quizNoteGate = require("./quiz-note-gate");
const quizport = require("./quizport");
const sourceRecall = require("./source-recall");
const noteReview = require("./note-review");
const reviewCalendar = require("./review-calendar");
const studyStats = require("./study-stats");
const localEvents = require("./local-events");
const reviewSession = require("./review-session");
const durability = require("./durability");
const studyCounters = require("./study-counters");
const pomodoro = require("./pomodoro");
const noteReviewDock = require("./note-review-dock");
const sessionReport = require("./session-report");
const { PomodoroView } = require("./pomodoro-view");
const { FocusDayView } = require("./focus-day-view");
const { hubViewClass, QtHubView } = require("./hub-view");
const hubs = require("./hubs");
const focusDay = require("./focus-day");
const taskDates = require("./task-dates");
const taskMirror = require("./task-mirror");
const { NoteReviewDock } = require("./note-review-dock");
const { ReviewCalendarView } = require("./review-calendar-view");
const { StudyStatsView } = require("./study-stats-view");
const { LocalEventModal, LocalEventsView } = require("./local-events-view");
const spacedEverything = require("./spaced-everything");
const { NoteReviewModal } = require("./note-review-modal");
const { SpacedEverythingCaptureModal } = require("./spaced-everything-modal");
const quizGenerator = require("./quiz-generator");
const cardGenerator = require("./card-generator");
const spacedQuiz = require("./spaced-quiz");
const autoAnki = require("./auto-anki");
const text2anki = require("./text2anki");
const { AutoAnkiModal } = require("./auto-anki-modal");
const studyBundle = require("./study-bundle");
const studyBundleImport = require("./study-bundle-import");
const zipWrite = require("./zip-write");
const epub = require("./epub");
const epubAnnotations = require("./epub-annotations");
const { EpubReaderModal } = require("./epub-reader-modal");
const { MAX_OPENCODE_MAJOR, OpenCodeManager, assertExtractedTree, candidateAssetNames, chooseRelease, downloadFile, extractArchive, findBinaryIn, mergeAuth, opencodeMajor, permissionConfigContent, platformTriple } = require("./opencode-manager");
const { buildTestSet, computeStats, errorLog, fmtPct, overallStats, packTestSession, parseHistory, sliceQuestionRange, statVals, suggestMinutes, trendBy, trendDelta, unpackTestSession, weakestRow, weekStart, weeklyAccuracy } = require("./stats");
const { InsightsView } = require("./insights-view");
const { TestView } = require("./exam-view");
const { TodayView } = require("./today-view");
const { ASSIGNMENTS_TABS, CARDS_TABS, GLOBAL_TABS, MCQ_TABS, QuestionTrackerSettingTab, SETTINGS_MODULES } = require("./settings-tab");
const assignments = require("./assignments");
const { AssignmentsView } = require("./assignments-view");
const { AssignmentModal } = require("./assignments-modal");
const { renderAssignmentsSettings } = require("./assignments-settings");
const { CALENDAR_TABS } = require("./calendar-settings");
const cards = require("./cards");
const plainCards = require("./plain-cards");
const { CardView } = require("./cards-view");
const { CardModal, cardPreview } = require("./card-modal");
const couchdbSync = require("./couchdb-sync");
const cardsImport = require("./cards-import");
const ankiConnect = require("./anki-connect");
const apkg = require("./apkg");
const cardsExtract = require("./cards-extract");
const { CardExtractModal } = require("./cards-extract-modal");
const cardGrading = require("./card-grading");
const cardGradingAi = require("./card-grading-ai");
const cardGradeQueue = require("./card-grade-queue");
const cardGraderAccuracy = require("./card-grader-accuracy");
const { buildDueQueue, normalizeDailyCap, DueQueueModal } = require("./due-queue");
const { MixedReviewModal, buildMixedQueue, mixedQuestionAttempt } = require("./mixed-review");
const studyStatus = require("./study-status");
const studySkin = require("./study-skin");
const { StudyStatusModal } = require("./study-status-modal");
const { renderSettingsTabs } = require("./settings-ui");
const { FindQuestionModal, FolderFilterSuggest, QuestionFolderModal } = require("./modals");
const { ImportCompleteModal } = require("./import-complete-modal");
const { AiImportHelpModal, importAiState } = require("./ai-import-modal");
const aiConnection = require("./ai-connection");
const { renderAiConnectionForm } = require("./ai-connection-form");
const courseNotes = require("./course-notes");
const paperScanner = require("./paper-scanner");
const documentClassify = require("./document-classify");
const conceptMastery = require("./concept-mastery");
const knowledgeRecord = require("./knowledge-record");
const knowledgeStore = require("./knowledge-store");
const qtiArchive = require("./qti-archive");
const { DocumentReviewModal } = require("./document-review-modal");
const ocr = require("./ocr");
const { OcrModal } = require("./ocr-modal");
const { QUICK_START_URL, aiReady, emptyState, hasValidQuestion, scanQuestionNotes } = require("./empty-state");
const { isExamReady, loadQuestionData, makeKeyboardClickable, normalizeExamReadyPasses, renderMarkdownInto } = require("./view-helpers");
const offline = require("./offline");
const documents = require("./documents");
const calendarIcs = require("./calendar-ics");
const calendarModel = require("./calendar-model");
const calendarNotes = require("./calendar-notes");
const calendarInterop = require("./calendar-interop");
const calendarWeek = require("./calendar-week");
const { CalendarView, StudySlotModal, parseScheduleBlock } = require("./calendar-view");
const { QUICK_TIME_OPTIONS, QUICK_COUNT_OPTIONS, buildQuickQueue, createQuickSession, packQuickSession, pauseQuickSession, quickRemainingSeconds, resumeQuickSession, unpackQuickSession } = require("./quick-practice");
const quickPractice = require("./quick-practice");
const referenceData = require("./reference-data");
const pdfAnnotations = require("./pdf-annotations");
const pdfInk = require("./pdf-ink");
const strings = require("./strings");
const { PdfAnnotationModal } = require("./pdf-annotation-modal");
const welcome = require("./welcome");
const focus = require("./focus");
const studyPlan = require("./study-plan");
const analytics = require("./analytics");
const analyticsEmbed = require("./analytics-embed");
const progress = require("./progress");
const { FocusLogModal } = require("./focus-modal");
const { WelcomeModal } = require("./welcome-modal");
const whatsNew = require("./whats-new");
const { WhatsNewModal } = require("./whats-new-modal");
const hotkeyAudit = require("./hotkey-audit");
const { HotkeyAuditModal } = require("./hotkey-audit-modal");
const referenceElements = require("./reference-elements");
const referenceGraph = require("./reference-graph");
const { ReferenceView } = require("./reference-view");
const apScore = require("./ap-score");
const apResources = require("./ap-resources");
const apExamHistory = require("./ap-exam-history");
const frq = require("./frq");
const referenceSheets = require("./reference-sheets");
const handwriting = require("./handwriting");
const frqImport = require("./frq-import");
const { FrqImportPreviewModal, FrqPdfPickerModal } = require("./frq-import-modal");
const { FrqGraderModal, NewFrqNoteModal } = require("./frq-modal");
const { StudyMatchModal } = require("./study-match-modal");
const apResourceNotes = require("./ap-resource-notes");
const apExamResources = require("./ap-exam-resources");
const { REFERENCE_TABS, renderReferenceSettings } = require("./reference-settings");
const dailyQuiz = require("./daily-quiz");
const simpleQuiz = require("./simple-quiz");
const simpleNoteQuiz = require("./simple-note-quiz");
const { SimpleNoteQuizModal } = require("./simple-note-quiz-modal");
const adaptiveSession = require("./adaptive-session");
const reminder = require("./reminder");
const osNotifications = require("./os-notifications");
const { renderDailySettings } = require("./daily-quiz-settings");
const provenance = require("./provenance");
const transcript = require("./transcript");
const { TranscriptPracticeModal } = require("./transcript-modal");
const resultsExport = require("./results-export");
const support = require("./support");

module.exports = QuestionTrackerPlugin;
QuestionTrackerPlugin.__test = {
  makeKeyboardClickable,
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get util() {
    return require("./util");
  },
  get calendarSettings() {
    return require("./calendar-settings");
  },
  get graphExport() {
    return require("./graph-export");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get studyBlocks() {
    return require("./study-blocks");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get recentFiles() {
    return require("./recent-files");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get recentFilesView() {
    return require("./recent-files-view");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get firstRun() {
    return require("./first-run");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get capabilityMap() {
    return require("./capability-map");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get capabilityMapView() {
    return require("./capability-map-view");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get uiErrors() {
    return require("./ui-errors");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get graphExamples() {
    return require("./graph-examples");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get statistics() {
    return require("./statistics");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get calculus() {
    return require("./calculus");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get graphAccessibility() {
    return require("./graph-accessibility");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get graphFolders() {
    return require("./graph-folders");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get graphTable() {
    return require("./graph-table");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get graphPrint() {
    return require("./graph-print");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get graphImage() {
    return require("./graph-image");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get graphHistory() {
    return require("./graph-history");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get graphPaper() {
    return require("./graph-paper");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get graphSummation() {
    return require("./graph-summation");
  },
  DEFAULT_SETTINGS,
  get errorTypesForQuestion() {
    return require("./constants").errorTypesForQuestion;
  },
  finalizeNote,
  API_SYSTEM,
  parseNote,
  fmtDate,
  fmtDateTime,
  isDue,
  weightOf,
  adaptiveWeight,
  adaptiveTargetRank,
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get masteryPicker() {
    return require("./mastery-picker");
  },
  matchFilters,
  filterOptions,
  matchSets,
  folderChain,
  folderLabel,
  pickQuestion,
  parseSections,
  extractRationale,
  answerFromSection,
  answerSetFromSection,
  answerTrueFalseFromSection,
  findAnswerKey,
  inferMode,
  modelFromString,
  friendlyError,
  partsToTurns,
  buildTutorContext,
  buildGeneralContext,
  PracticeView,
  practiceKeys,
  practiceFullscreen,
  practiceTools,
  OpenCodeClient,
  API_PRESETS,
  ApiClient,
  friendlyApiError,
  apiTurns,
  REQUEST_TIMEOUT_MS,
  LOCAL_REQUEST_TIMEOUT_MS,
  localProvider,
  modelDiscovery,
  reading,
  tagTimer,
  tally,
  textTimer,
  ChatPanel,
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get agentRetrieval() {
    return require("./agent-retrieval");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatHistory() {
    return require("./chat-history");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatStream() {
    return require("./chat-stream");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatSessions() {
    return require("./chat-sessions");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatBudget() {
    return require("./chat-budget");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatSkills() {
    return require("./chat-skills");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatProjects() {
    return require("./chat-projects");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatMemoryModal() {
    return require("./chat-memory-modal");
  },
  get chatMemory() {
    return require("./chat-memory");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatExport() {
    return require("./chat-export");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatBranches() {
    return require("./chat-branches");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatPlan() {
    return require("./chat-plan");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatPdf() {
    return require("./chat-pdf");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatPdfModal() {
    return require("./chat-pdf-modal");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get aiToolReviewModal() {
    return require("./ai-tool-review-modal");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatPricing() {
    return require("./chat-pricing");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatMentions() {
    return require("./chat-mentions");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatBookmarks() {
    return require("./chat-bookmarks");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatModels() {
    return require("./chat-models");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get chatCompact() {
    return require("./chat-compact");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get diagnostics() {
    return require("./diagnostics");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get localModels() {
    return require("./local-models");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get readingCompanion() {
    return require("./reading-companion");
  },
  tutorPresets,
  aiContext,
  aiService,
  aiTools,
  mathRendering,
  smiles,
  stemDiagrams,
  renderMarkdownInto,
  loadQuestionData,
  noteContext,
  aiWriteGuard,
  cardWriteDiff,
  agentWriteGuard,
  agentEditReview,
  AgentEditReviewModal,
  CalculationPreviewModal,
  secretKeys,
  urlSafety,
  svgSafety,
  fileExplorer,
  history,
  distractorQuality,
  testSections,
  aiWrites,
  weakSpot,
  answerVerification,
  // Lazy: keeps the import prompt testable without loading the agent surface.
  get importer() {
    return require("./importer");
  },
  // Lazy: keeps the overnight check queue out of the startup path.
  get overnightChecks() {
    return require("./overnight-checks");
  },
  // Lazy: keeps the overnight run journal out of the startup path.
  get overnightRun() {
    return require("./overnight-run");
  },
  // Lazy: the unattended snapshot is only exercised by its own tests.
  get importModal() {
    return require("./import-modal");
  },
  // Lazy: keeps the verification pass out of the startup path.
  get answerCheckQueue() {
    return require("./answer-check-queue");
  },
  get FlaggedAnswersModal() {
    return require("./flagged-answers-modal").FlaggedAnswersModal;
  },
  computedVerification,
  figures,
  calculator,
  matrix,
  complex,
  graphComplex,
  geometry,
  geometryPanel,
  fsrsTrain,
  mindmap,
  pdfDeepLink,
  pdfBacklinks,
  pdfLatex,
  graph3d,
  graph3dPanel,
  graph3dExport,
  audioTrace,
  vectorField,
  vectorPanel,
  WeakSpotModal,
  QuickAddModal,
  quickAdd,
  quizClipboard,
  examBlock,
  quizMaker,
  satMath,
  sfcCards,
  cbtExam,
  cardArchive,
  studyNudge,
  courseTemplates,
  schedulerFit,
  studyMap,
  vaultSearch,
  intervalPreview,
  cram,
  contextRetrieval,
  simpleFlashcards,
  quizBlock,
  quizNoteGate,
  quizport,
  sourceRecall,
  couchdbSync,
  cardPreview,
  noteReview,
  reviewCalendar,
  studyStats,
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get snapshotCache() {
    return require("./snapshot-cache");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get classDots() {
    return require("./class-dots");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get weekImage() {
    return require("./week-image");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get taskChips() {
    return require("./task-chips");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get editorDiffNav() {
    return require("./editor-diff-nav");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get agentEditJournal() {
    return require("./agent-edit-journal");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get agentEditHistoryModal() {
    return require("./agent-edit-history-modal");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get taskChipDateModal() {
    return require("./task-chip-date-modal");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get quizDedup() {
    return require("./quiz-dedup");
  },
  localEvents,
  noteReviewDock,
  sessionReport,
  reviewSession,
  durability,
  studyCounters,
  pomodoro,
  PomodoroView,
  focusDay,
  FocusDayView,
  hubs,
  hubViewClass,
  QtHubView,
  taskDates,
  taskMirror,
  NoteReviewDock,
  ReviewCalendarView,
  StudyStatsView,
  LocalEventsView,
  LocalEventModal,
  spacedEverything,
  NoteReviewModal,
  SpacedEverythingCaptureModal,
  quizGenerator,
  cardGenerator,
  spacedQuiz,
  autoAnki,
  AutoAnkiModal,
  text2anki,
  studyBundle,
  studyBundleImport,
  // Lazy: folder sharing is only needed when a share or import starts.
  get folderShare() {
    return require("./folder-share");
  },
  zipWrite,
  epub,
  epubAnnotations,
  EpubReaderModal,
  // Lazy: the one-off service-export importers are only needed when an import runs, not at plugin startup.
  get serviceImport() {
    return require("./service-import");
  },
  OpenCodeManager,
  permissionConfigContent,
  MAX_OPENCODE_MAJOR,
  opencodeMajor,
  platformTriple,
  candidateAssetNames,
  chooseRelease,
  mergeAuth,
  downloadFile,
  extractArchive,
  assertExtractedTree,
  findBinaryIn,
  replaceMyNotes,
  gradeAnswer,
  gradeAnswerDetailed: numericGrading.gradeAnswerDetailed,
  numericGrading,
  answerTypes,
  matching,
  mochiExport,
  apkgExport,
  learnkit,
  parameterized,
  applyAttempt,
  applySkip,
  fsrs,
  fsrsFit,
  sm2,
  setLastErrorType,
  fillDefaults,
  // folders, ids, stats, errors, tests, import checks
  filterOptionCounts,
  renameFolderPath,
  renameFolderInSettings,
  officialIdOf,
  indexOfficialIds,
  findDuplicateIds,
  statVals,
  computeStats,
  weakestRow,
  overallStats,
  parseHistory,
  errorLog,
  buildTestSet,
  sliceQuestionRange,
  suggestMinutes,
  noteIssues,
  cacheIssues,
  groupIssues,
  buildReportMarkdown,
  fmtPct,
  cloneFilters,
  hasFilters,
  InsightsView,
  TestView,
  TodayView,
  TaskListView,
  QuestionTrackerSettingTab,
  SETTINGS_MODULES,
  GLOBAL_TABS,
  MCQ_TABS,
  ASSIGNMENTS_TABS,
  CARDS_TABS,
  REFERENCE_TABS,
  renderReferenceSettings,
  referenceData,
  apScore,
  apResources,
  apExamHistory,
  frq,
  frqImport,
  FrqImportPreviewModal,
  FrqPdfPickerModal,
  handwriting,
  referenceSheets,
  FrqGraderModal,
  NewFrqNoteModal,
  StudyMatchModal,
  apResourceNotes,
  apExamResources,
  pdfAnnotations,
  pdfInk,
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get pdfAnnotatorSidebar() {
    return require("./pdf-annotator-sidebar");
  },
  get pdfInkModal() { return require("./pdf-ink-modal"); },
  get pdfEditor() { return require("./pdf-editor"); },
  get pdfEditorModal() { return require("./pdf-editor-modal"); },
  PdfAnnotationModal,
  get PdfInkModal() { return require("./pdf-ink-modal").PdfInkModal; },
  welcome,
  whatsNew,
  strings,
  WelcomeModal,
  WhatsNewModal,
  hotkeyAudit,
  HotkeyAuditModal,
  focus,
  studyPlan,
  analytics,
  progress,
  buildProgress: progress.buildProgress,
  buildMastery: progress.buildMastery,
  buildMasteryTrend: progress.buildMasteryTrend,
  masteryTrendText: progress.masteryTrendText,
  masteryBandOf: progress.masteryBandOf,
  memoryOf: progress.memoryOf,
  masteryWindowDays: progress.masteryWindowDays,
  masteryScopes: progress.masteryScopes,
  scopeQuestions: progress.scopeQuestions,
  bandQuestions: progress.bandQuestions,
  buildWeeks: progress.buildWeeks,
  buildMomentum: progress.buildMomentum,
  buildCourses: progress.buildCourses,
  buildDashboard: analytics.buildDashboard,
  buildHeatmap: analytics.buildHeatmap,
  buildCalibration: analytics.buildCalibration,
  buildRetention: analytics.buildRetention,
  buildGradeSnapshot: analytics.buildGradeSnapshot,
  gradeLetter: analytics.gradeLetter,
  activityLevel: analytics.activityLevel,
  analyticsEmbed,
  parseDashboardBlock: analyticsEmbed.parseDashboardBlock,
  renderDashboardEmbed: analyticsEmbed.renderDashboardEmbed,
  FocusLogModal,
  referenceElements,
  referenceGraph,
  ReferenceView,
  assignments,
  provenance,
  transcript,
  TranscriptPracticeModal,
  resultsExport,
  support,
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get thinkFirst() {
    return require("./think-first");
  },
  AssignmentsView,
  AssignmentModal,
  renderAssignmentsSettings,
  CALENDAR_TABS,
  cards,
  plainCards,
  cardsImport,
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get pdf() {
    return require("./pdf");
  },
  ankiConnect,
  apkg,
  cardsExtract,
  CardExtractModal,
  cardGrading,
  cardGradingAi,
  cardGradeQueue,
  cardGraderAccuracy,
  buildDueQueue,
  normalizeDailyCap,
  buildMixedQueue,
  mixedQuestionAttempt,
  MixedReviewModal,
  DueQueueModal,
  studyStatus,
  studySkin,
  StudyStatusModal,
  StudyToolsView,
  StudyWorkspaceView,
  studyTools,
  studyToolSettings,
  settingsGlobal,
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get settingsCategories() {
    return require("./settings-categories");
  },
  readingLibrary,
  studyWorkspace,
  timeBlocks,
  calendarPlanner,
  citations,
  readAloud,
  lectureCompiler,
  courseHealth,
  CourseOverviewModal,
  audioBookmarks,
  feynmanAi,
  pdfAnnotationIndex,
  vaultTaskIndex,
  taskTags,
  glossary,
  wordnet,
  tableEditor,
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get tableControls() {
    return require("./table-controls-view");
  },
  // Lazy: a test-surface entry must not be paid for at plugin startup.
  get tableCsvModal() {
    return require("./table-csv-modal");
  },
  writingSessions,
  voiceMemo,
  whisperRegistry,
  // Lazy: the transcriber, installer, note builder and picker are needed only when a recording is transcribed.
  get whisperRun() {
    return require("./whisper-run");
  },
  get whisperWav() {
    return require("./whisper-wav");
  },
  get whisperNote() {
    return require("./whisper-note");
  },
  get whisperInstall() {
    return require("./whisper-install");
  },
  get whisperPicker() {
    return require("./whisper-picker");
  },
  cornell,
  CardView,
  CardModal,
  renderSettingsTabs,
  FolderFilterSuggest,
  QuestionFolderModal,
  FindQuestionModal,
  // Lazy: the import modal is only needed when an import is opened.
  get PdfImportModal() {
    return require("./import-modal").PdfImportModal;
  },
  ImportCompleteModal,
  get moveNoticeToMain() {
    return require("./import-modal").moveNoticeToMain;
  },
  AiImportHelpModal,
  importAiState,
  aiConnection,
  renderAiConnectionForm,
  courseNotes,
  paperScanner,
  documentClassify,
  conceptMastery,
  knowledgeRecord,
  knowledgeStore,
  qtiArchive,
  DocumentReviewModal,
  ocr,
  OcrModal,
  documents,
  documentCards,
  agentView,
  agentNote,
  quickAsk,
  QuickAskModal,
  QuickChatModal,
  studyCommands,
  QUICK_START_URL,
  aiReady,
  emptyState,
  hasValidQuestion,
  scanQuestionNotes,
  isExamReady,
  normalizeExamReadyPasses,
  offline,
  weekStart,
  weeklyAccuracy,
  trendBy,
  trendDelta,
  packTestSession,
  unpackTestSession,
  dailyQuiz,
  simpleQuiz,
  simpleNoteQuiz,
  SimpleNoteQuizModal,
  adaptiveSession,
  reminder,
  osNotifications,
  renderDailySettings,
  quickPractice,
  QUICK_TIME_OPTIONS,
  QUICK_COUNT_OPTIONS,
  buildQuickQueue,
  createQuickSession,
  packQuickSession,
  pauseQuickSession,
  unpackQuickSession,
  quickRemainingSeconds,
  resumeQuickSession,
  // calendar module
  calendarIcs,
  calendarModel,
  calendarNotes,
  calendarInterop,
  calendarWeek,
  CalendarView,
  StudySlotModal,
  parseScheduleBlock,
};
