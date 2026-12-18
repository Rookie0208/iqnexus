import mongoose from "mongoose";

/**
 * Result Configuration Model
 * Stores settings for result display and publication
 */
const ResultConfigSchema = new mongoose.Schema({
  // Subject/Exam identifier (e.g., "IQMOL1", "IQEOL1")
  subject: {
    type: String,
    required: true,
  },
  
  // Class level (1-12 or "KG")
  classLevel: {
    type: String,
    required: true,
  },
  
  // Batch/Academic year
  batchId: {
    type: String,
    default: "2024-25",
  },
  
  // Topic names per SPR section (section1 … section10 keys in object)
  topicNames: {
    type: mongoose.Schema.Types.Mixed,
    default: () => ({
      section1: "Section 1",
      section2: "Section 2",
      section3: "Section 3",
      section4: "Section 4",
      section5: "Section 5",
    }),
  },

  topicCount: {
    type: Number,
    default: 5,
    min: 1,
    max: 10,
  },
  
  // Rank visibility settings
  rankVisibility: {
    schoolRank: { type: Boolean, default: true },
    zonalRank: { type: Boolean, default: true },
    nationalRank: { type: Boolean, default: true },
    internationalRank: { type: Boolean, default: true },
    classRank: { type: Boolean, default: true },
    sectionRank: { type: Boolean, default: true },
  },
  
  // Display settings
  displaySettings: {
    showPercentileScore: { type: Boolean, default: true },
    showQualificationStatus: { type: Boolean, default: true },
    showTopicPerformance: { type: Boolean, default: true },
    showAIChart: { type: Boolean, default: true },
  },
  
  // Publication status
  isPublished: {
    type: Boolean,
    default: false,
  },
  
  publishedAt: {
    type: Date,
    default: null,
  },
  
  publishedBy: {
    type: String,
    default: null,
  },

  /** Student portal access per certificate type (admin must publish after generating PDFs) */
  certificatePublish: {
    participation: { type: Boolean, default: false },
    l1: { type: Boolean, default: false },
    l2: { type: Boolean, default: false },
    prize: { type: Boolean, default: false },
  },

  certificatesPublishedAt: {
    type: Date,
    default: null,
  },

  certificatesPublishedBy: {
    type: String,
    default: null,
  },
  
  // Rating scale configuration
  ratingScale: {
    type: mongoose.Schema.Types.Mixed,
    default: {
      bands: [
        { min: 90, max: 100, label: "Exceptional", emoji: "🌟", color: "#15803d" },
        { min: 80, max: 89, label: "Excellent", emoji: "⭐", color: "#22c55e" },
        { min: 70, max: 79, label: "Very Good", emoji: "👍", color: "#3b82f6" },
        { min: 60, max: 69, label: "Good", emoji: "😊", color: "#06b6d4" },
        { min: 50, max: 59, label: "Progressing", emoji: "📈", color: "#eab308" },
        { min: 40, max: 49, label: "Developing", emoji: "🌱", color: "#f97316" },
        { min: 0, max: 39, label: "Emerging", emoji: "💪", color: "#ef4444" },
      ],
    },
  },

  // ===== QUALIFICATION SETTINGS =====
  // Configurable qualifying percentage (admin can change anytime)
  qualifyingPercentage: {
    type: Number,
    default: 40,
    min: 0,
    max: 100,
  },

  // ===== RESULT WORKFLOW STATUS =====
  // Draft → Review → Approved → Locked & Published
  resultStatus: {
    type: String,
    enum: ["draft", "review", "approved", "locked"],
    default: "draft",
  },

  // Who moved the result to each status
  statusHistory: [{
    status: { type: String, enum: ["draft", "review", "approved", "locked", "unlocked"] },
    changedBy: { type: String }, // admin email or ID
    changedByRole: { type: String }, // "admin" or "superadmin"
    changedAt: { type: Date, default: Date.now },
    note: { type: String, default: "" },
  }],

  // Whether the result is locked (only super admin can unlock)
  isLocked: {
    type: Boolean,
    default: false,
  },

  lockedAt: {
    type: Date,
    default: null,
  },

  lockedBy: {
    type: String,
    default: null,
  },

  // Who approved the result
  approvedAt: {
    type: Date,
    default: null,
  },

  approvedBy: {
    type: String,
    default: null,
  },

}, { timestamps: true });

// Compound unique index
ResultConfigSchema.index({ subject: 1, classLevel: 1, batchId: 1 }, { unique: true });

const modelName = "result-configs";
export const ResultConfig = mongoose.models[modelName] || mongoose.model(modelName, ResultConfigSchema, modelName);
