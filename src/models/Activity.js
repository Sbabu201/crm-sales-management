const mongoose = require('mongoose');
const {
  ACTIVITY_TYPES,
  ACTIVITY_STATUSES,
  RELATED_ENTITY_TYPES,
} = require('../config/constants');

const activitySchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ACTIVITY_TYPES,
      required: [true, 'Activity type is required'],
    },
    title: {
      type: String,
      required: [true, 'Activity title is required'],
      trim: true,
      minlength: 2,
      maxlength: 160,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Assigned user is required'],
    },
    dueDate: {
      type: Date,
      required: [true, 'Due date is required'],
    },
    status: {
      type: String,
      enum: ACTIVITY_STATUSES,
      default: 'Pending',
      required: true,
    },
    relatedTo: {
      entityType: {
        type: String,
        enum: RELATED_ENTITY_TYPES,
        required: [true, 'Related entity type is required'],
      },
      entityId: {
        type: mongoose.Schema.Types.ObjectId,
        refPath: 'relatedTo.entityType',
        required: [true, 'Related entity ID is required'],
      },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    completedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (doc, ret) => {
        delete ret.__v;
        delete ret.id;
        // Dynamically evaluate overdue status based on dueDate and status
        if (ret.status !== 'Completed' && ret.dueDate && new Date(ret.dueDate) < new Date()) {
          ret.status = 'Overdue';
          ret.isOverdue = true;
        } else {
          ret.isOverdue = false;
        }
        return ret;
      },
    },
    toObject: {
      virtuals: true,
    },
  }
);

activitySchema.virtual('effectiveStatus').get(function getEffectiveStatus() {
  if (this.status === 'Completed') return 'Completed';
  if (this.dueDate && this.dueDate < new Date()) return 'Overdue';
  return 'Pending';
});

activitySchema.index({ assignedTo: 1 });
activitySchema.index({ status: 1 });
activitySchema.index({ dueDate: 1 });
activitySchema.index({ type: 1 });
activitySchema.index({ createdAt: -1 });
activitySchema.index({ assignedTo: 1, status: 1, dueDate: 1 });
activitySchema.index({ 'relatedTo.entityType': 1, 'relatedTo.entityId': 1 });

module.exports = mongoose.model('Activity', activitySchema);
