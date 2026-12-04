const mongoose = require('mongoose');
const {
  DEFAULT_STAGE_PROBABILITIES,
  LEAD_SOURCES,
  LEAD_PRIORITIES,
} = require('../config/constants');

const crmConfigSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'default',
      unique: true,
    },
    defaultLeadPriority: {
      type: String,
      enum: LEAD_PRIORITIES,
      default: 'Medium',
    },
    enabledLeadSources: {
      type: [String],
      default: () => [...LEAD_SOURCES],
    },
    stageProbabilities: {
      Qualification: { type: Number, min: 0, max: 100, default: DEFAULT_STAGE_PROBABILITIES.Qualification },
      Discovery: { type: Number, min: 0, max: 100, default: DEFAULT_STAGE_PROBABILITIES.Discovery },
      Proposal: { type: Number, min: 0, max: 100, default: DEFAULT_STAGE_PROBABILITIES.Proposal },
      Negotiation: { type: Number, min: 0, max: 100, default: DEFAULT_STAGE_PROBABILITIES.Negotiation },
      Won: { type: Number, min: 100, max: 100, default: 100 },
      Lost: { type: Number, min: 0, max: 0, default: 0 },
    },
    allowAdminReopenClosedDeals: {
      type: Boolean,
      default: false,
    },
    requireExpectedClosingDateInFuture: {
      type: Boolean,
      default: true,
    },
    defaultCurrency: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'USD',
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

module.exports = mongoose.model('CrmConfig', crmConfigSchema);
