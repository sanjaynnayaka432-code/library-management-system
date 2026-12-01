const bcrypt = require('bcryptjs');
const { query } = require('../config/db');
const { generateToken } = require('../config/jwt');
const { createNotification } = require('../services/notificationService');
const { isValidEmail, isValidSafeUrl } = require('../utils/validators');

// POST /api/auth/register
const register = async (req, res, next) => {
  try {
    const { name, email, password, phone } = req.body || {};

    if (!name || typeof name !== 'string' || !email || !password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Name, email, and password are required'
      });
    }

    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Name must be between 2 and 100 characters'
      });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address'
      });
    }

    if (password.length < 6 || password.length > 72) {
      return res.status(400).json({
        success: false,
        message: 'Password must be between 6 and 72 characters'
      });
    }

    if (phone !== undefined && phone !== null && String(phone).trim().length > 20) {
      return res.status(400).json({
        success: false,
        message: 'Phone number cannot exceed 20 characters'
      });
    }

    // Check existing email
    const [existing] = await query('SELECT id FROM users WHERE email = ?', [email.toLowerCase().trim()]);
    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists'
      });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Insert student user
    const [result] = await query(
      `INSERT INTO users (name, email, password, phone, role, status, created_at)
       VALUES (?, ?, ?, ?, 'STUDENT', 'ACTIVE', NOW())`,
      [name.trim(), email.toLowerCase().trim(), hashedPassword, phone || null]
    );

    const newUserId = result.insertId;

    // Welcome notification
    await createNotification(
      newUserId,
      'Welcome to LibXVerse!',
      'Your student library account has been created. You can now browse our catalog, borrow books, and reserve titles.',
      'SUCCESS'
    );

    // Generate JWT
    const token = generateToken({ id: newUserId, role: 'STUDENT' });

    res.status(201).json({
      success: true,
      message: 'Account registered successfully',
      token,
      user: {
        id: newUserId,
        name: name.trim(),
        email: email.toLowerCase().trim(),
        phone: phone || null,
        role: 'STUDENT',
        status: 'ACTIVE'
      }
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/login
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required'
      });
    }

    if (password.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    const trimmedEmail = email.toLowerCase().trim();
    let [users] = await query('SELECT * FROM users WHERE email = ?', [trimmedEmail]);
    if (users.length === 0 && trimmedEmail === 'admin@libxverse.com') {
      [users] = await query('SELECT * FROM users WHERE email = ?', ['admin@librax.com']);
    }
    if (users.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    const user = users[0];

    if (user.status !== 'ACTIVE') {
      return res.status(403).json({
        success: false,
        message: 'Account is deactivated. Please contact the library administrator.'
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    const token = generateToken({ id: user.id, role: user.role });

    res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        status: user.status,
        profile_image: user.profile_image,
        created_at: user.created_at
      }
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/auth/me
const getMe = async (req, res, next) => {
  try {
    const [users] = await query(
      `SELECT id, name, email, phone, role, status, profile_image, created_at, updated_at 
       FROM users WHERE id = ?`,
      [req.user.id]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.status(200).json({
      success: true,
      user: users[0]
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/auth/profile
const updateProfile = async (req, res, next) => {
  try {
    const { name, phone, profile_image, profileImage } = req.body || {};
    const userId = req.user.id;

    if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Name must be between 2 and 100 characters'
      });
    }

    if (phone !== undefined && phone !== null && String(phone).trim().length > 20) {
      return res.status(400).json({
        success: false,
        message: 'Phone number cannot exceed 20 characters'
      });
    }

    const imageToSave = profile_image !== undefined ? profile_image : (profileImage !== undefined ? profileImage : null);
    if (imageToSave !== null && !isValidSafeUrl(imageToSave)) {
      return res.status(400).json({
        success: false,
        message: 'Profile image must be a valid http:// or https:// URL'
      });
    }

    if (imageToSave !== null) {
      await query(
        'UPDATE users SET name = ?, phone = ?, profile_image = ?, updated_at = NOW() WHERE id = ?',
        [name.trim(), phone || null, imageToSave, userId]
      );
    } else {
      await query(
        'UPDATE users SET name = ?, phone = ?, updated_at = NOW() WHERE id = ?',
        [name.trim(), phone || null, userId]
      );
    }

    const [updated] = await query(
      'SELECT id, name, email, phone, role, status, profile_image, created_at FROM users WHERE id = ?',
      [userId]
    );

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      user: updated[0]
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/auth/profile/stats - Borrowing statistics for student profile
const getProfileStats = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const [totalBorrows] = await query('SELECT COUNT(*) as count FROM transactions WHERE user_id = ?', [userId]);
    const [currentlyBorrowed] = await query(
      'SELECT COUNT(*) as count FROM transactions WHERE user_id = ? AND status IN ("ISSUED", "OVERDUE")',
      [userId]
    );
    const [returnedBooks] = await query(
      'SELECT COUNT(*) as count FROM transactions WHERE user_id = ? AND status = "RETURNED"',
      [userId]
    );
    const [overdueBooks] = await query(
      'SELECT COUNT(*) as count FROM transactions WHERE user_id = ? AND (status = "OVERDUE" OR (status = "ISSUED" AND due_date < CURRENT_DATE))',
      [userId]
    );
    const [pendingFines] = await query(
      'SELECT COALESCE(SUM(amount), 0) as total FROM fines WHERE user_id = ? AND status = "PENDING"',
      [userId]
    );
    const [activeReservations] = await query(
      'SELECT COUNT(*) as count FROM reservations WHERE user_id = ? AND status = "WAITING"',
      [userId]
    );
    const [favoritesCount] = await query(
      'SELECT COUNT(*) as count FROM favorites WHERE user_id = ?',
      [userId]
    );

    res.status(200).json({
      success: true,
      stats: {
        totalBorrows: totalBorrows[0].count || 0,
        currentlyBorrowed: currentlyBorrowed[0].count || 0,
        returnedBooks: returnedBooks[0].count || 0,
        overdueBooks: overdueBooks[0].count || 0,
        pendingFines: parseFloat(pendingFines[0].total) || 0,
        activeReservations: activeReservations[0].count || 0,
        favoritesCount: favoritesCount[0].count || 0
      }
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/auth/change-password
const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const userId = req.user.id;

    if (!currentPassword || typeof currentPassword !== 'string' || !newPassword || typeof newPassword !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Current password and new password are required'
      });
    }

    if (newPassword.length < 6 || newPassword.length > 72) {
      return res.status(400).json({
        success: false,
        message: 'New password must be between 6 and 72 characters'
      });
    }

    const [users] = await query('SELECT password FROM users WHERE id = ?', [userId]);
    if (users.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const isMatch = await bcrypt.compare(currentPassword, users[0].password);
    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: 'Current password is incorrect'
      });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    await query('UPDATE users SET password = ?, updated_at = NOW() WHERE id = ?', [hashedPassword, userId]);

    await createNotification(
      userId,
      'Password Changed',
      'Your account password was successfully updated.',
      'INFO'
    );

    res.status(200).json({
      success: true,
      message: 'Password changed successfully'
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  getMe,
  updateProfile,
  getProfileStats,
  changePassword
};
