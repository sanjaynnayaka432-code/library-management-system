const { query } = require('../config/db');
const { logAudit } = require('../services/auditService');
const { isValidEmail } = require('../utils/validators');

// GET /api/settings
const getSettings = async (req, res, next) => {
  try {
    const [settings] = await query('SELECT * FROM settings');
    const settingsMap = {};
    settings.forEach(s => {
      settingsMap[s.setting_key] = s.setting_value;
    });

    res.status(200).json({
      success: true,
      settings: settingsMap,
      details: settings
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/settings
const updateSettings = async (req, res, next) => {
  try {
    const {
      borrowing_period_days,
      fine_rate_per_day,
      max_books_per_student,
      max_renewal_limit,
      renewal_period_days,
      library_name,
      contact_email,
      reservation_hold_days,
      library_contact_email,
      library_contact_phone,
      notification_email_enabled
    } = req.body || {};

    // Validate numeric policy ranges before saving
    const intValidations = [
      { key: 'borrowing_period_days', val: borrowing_period_days, min: 1, max: 365 },
      { key: 'max_books_per_student', val: max_books_per_student, min: 1, max: 50 },
      { key: 'max_renewal_limit', val: max_renewal_limit, min: 0, max: 20 },
      { key: 'renewal_period_days', val: renewal_period_days, min: 1, max: 365 },
      { key: 'reservation_hold_days', val: reservation_hold_days, min: 1, max: 30 }
    ];

    for (const item of intValidations) {
      if (item.val !== undefined) {
        const parsed = Number(item.val);
        if (!Number.isInteger(parsed) || parsed < item.min || parsed > item.max) {
          return res.status(400).json({
            success: false,
            message: `${item.key} must be an integer between ${item.min} and ${item.max}`
          });
        }
      }
    }

    if (fine_rate_per_day !== undefined) {
      const rate = Number(fine_rate_per_day);
      if (!Number.isFinite(rate) || rate < 0 || rate > 10000) {
        return res.status(400).json({
          success: false,
          message: 'fine_rate_per_day must be a number between 0 and 10000'
        });
      }
    }

    if (contact_email !== undefined && contact_email !== '' && !isValidEmail(contact_email)) {
      return res.status(400).json({ success: false, message: 'contact_email must be a valid email address' });
    }

    if (library_contact_email !== undefined && library_contact_email !== '' && !isValidEmail(library_contact_email)) {
      return res.status(400).json({ success: false, message: 'library_contact_email must be a valid email address' });
    }

    if (library_name !== undefined && (typeof library_name !== 'string' || library_name.trim().length < 2 || library_name.trim().length > 150)) {
      return res.status(400).json({ success: false, message: 'library_name must be between 2 and 150 characters' });
    }

    const updates = [
      ['borrowing_period_days', borrowing_period_days, 'Default loan period in days'],
      ['fine_rate_per_day', fine_rate_per_day, 'Fine amount per overdue day in INR'],
      ['max_books_per_student', max_books_per_student, 'Maximum simultaneous books allowed per student'],
      ['max_renewal_limit', max_renewal_limit, 'Maximum number of times a book loan can be renewed'],
      ['renewal_period_days', renewal_period_days, 'Loan extension period in days for each renewal'],
      ['library_name', library_name, 'Display institution name'],
      ['contact_email', contact_email, 'Helpdesk email contact'],
      ['reservation_hold_days', reservation_hold_days, 'Hold period for reserved returned books in days'],
      ['library_contact_email', library_contact_email, 'Institutional contact email'],
      ['library_contact_phone', library_contact_phone, 'Circulation desk helpline phone number'],
      ['notification_email_enabled', notification_email_enabled, 'Enable or disable outgoing notification alerts']
    ];

    for (const [key, val, description] of updates) {
      if (val !== undefined) {
        const sanitizedVal = typeof val === 'string' ? val.trim().slice(0, 255) : String(val);
        await query(
          `INSERT INTO settings (setting_key, setting_value, description)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE setting_value = ?`,
          [key, sanitizedVal, description, sanitizedVal]
        );
      }
    }

    if (req.user?.id) {
      await logAudit({
        adminId: req.user.id,
        action: 'SETTINGS_UPDATE',
        entityType: 'SETTINGS',
        description: 'Updated library system circulation and configuration policies',
        ipAddress: req.ip
      });
    }

    res.status(200).json({
      success: true,
      message: 'Library configuration updated successfully'
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getSettings,
  updateSettings
};
