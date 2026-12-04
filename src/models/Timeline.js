const mongoose = require('mongoose');
const {
  TIMELINE_ACTIONS,
  TIMELINE_ENTITY_TYPES,
} = require('../config/constants');

const timelineSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: TIMELINE_ACTIONS,
      required: true,
    },
    entityType: {
      type: String,
      enum: TIMELINE_ENTITY_TYPES,
      required: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    relatedLead: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      default: null,
    },
    relatedCustomer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      default: null,
    },
    relatedDeal: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deal',
      default: null,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    previousValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    newValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform: (doc, ret) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

timelineSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
timelineSchema.index({ relatedLead: 1, createdAt: -1 });
timelineSchema.index({ relatedCustomer: 1, createdAt: -1 });
timelineSchema.index({ relatedDeal: 1, createdAt: -1 });
timelineSchema.index({ performedBy: 1, createdAt: -1 });
timelineSchema.index({ action: 1, createdAt: -1 });
timelineSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Timeline', timelineSchema);
