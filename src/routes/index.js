const express = require('express');
const authRoutes = require('./authRoutes');
const userRoutes = require('./userRoutes');
const leadRoutes = require('./leadRoutes');
const customerRoutes = require('./customerRoutes');
const dealRoutes = require('./dealRoutes');
const activityRoutes = require('./activityRoutes');
const analyticsRoutes = require('./analyticsRoutes');
const timelineRoutes = require('./timelineRoutes');
const configRoutes = require('./configRoutes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/leads', leadRoutes);
router.use('/customers', customerRoutes);
router.use('/deals', dealRoutes);
router.use('/activities', activityRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/timeline', timelineRoutes);
router.use('/config', configRoutes);

module.exports = router;
