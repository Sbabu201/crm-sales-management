const mongoose = require('mongoose');
const { DEAL_STAGES } = require('../config/constants');

const dealSchema = new mongoose.Schema(
  {
    dealName: {
      type: String,
      required: [true, 'Deal name is required'],
      trim: true,
      minlength: 2,
      maxlength: 160,
    },
    lead: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      default: null,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: [true, 'Customer reference is required'],
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Assigned employee is required'],
    },
    dealValue: {
      type: Number,
      required: [true, 'Deal value is required'],
      validate: {
        validator: (val) => typeof val === 'number' && val > 0,
        message: 'Deal value must be greater than zero',
      },
    },
    probability: {
      type: Number,
      required: true,
      min: [0, 'Probability cannot be less than 0'],
      max: [100, 'Probability cannot exceed 100'],
      default: 20,
    },
    expectedRevenue: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    expectedClosingDate: {
      type: Date,
      required: [true, 'Expected closing date is required'],
    },
    actualClosingDate: {
      type: Date,
      default: null,
    },
    stage: {
      type: String,
      enum: DEAL_STAGES,
      default: 'Qualification',
      required: true,
    },
    lostReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    wonNotes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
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

dealSchema.index({ stage: 1 });
dealSchema.index({ assignedTo: 1 });
dealSchema.index({ customer: 1 });
dealSchema.index({ lead: 1 });
dealSchema.index({ expectedClosingDate: 1 });
dealSchema.index({ createdAt: -1 });
dealSchema.index({ stage: 1, assignedTo: 1 });
dealSchema.index({ assignedTo: 1, createdAt: -1 });
dealSchema.index({ stage: 1, dealValue: 1 });

dealSchema.pre('validate', function computeExpectedRevenue(next) {
  if (this.stage === 'Won') {
    this.probability = 100;
    if (!this.actualClosingDate) {
      this.actualClosingDate = new Date();
    }
  } else if (this.stage === 'Lost') {
    this.probability = 0;
    if (!this.actualClosingDate) {
      this.actualClosingDate = new Date();
    }
  }

  if (typeof this.dealValue === 'number' && typeof this.probability === 'number') {
    this.expectedRevenue = Number(((this.dealValue * this.probability) / 100).toFixed(2));
  }
  next();
});

module.exports = mongoose.model('Deal', dealSchema);
