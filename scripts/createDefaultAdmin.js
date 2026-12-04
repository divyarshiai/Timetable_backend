require('dotenv').config();
const { connectDatabase, disconnectDatabase } = require('../config/database');
const { getUserModel } = require('../models/User');
const crypto = require('crypto');

/**
 * Create default admin account
 */
async function createDefaultAdmin() {
  try {
    console.log('='.repeat(60));
    console.log('Creating Default Admin Account');
    console.log('='.repeat(60));
    console.log('');

    await connectDatabase();
    console.log('✓ Connected to MongoDB');
    console.log('');

    const User = getUserModel();

    // Check if admin already exists
    const existingAdmin = await User.findOne({
      $or: [
        { username: 'admin' },
        { email: 'admin@college.edu' }
      ]
    });

    if (existingAdmin) {
      console.log('⚠️  Admin account already exists!');
      console.log('');
      console.log('Existing Admin Details:');
      console.log(`   Username: ${existingAdmin.username}`);
      console.log(`   Email: ${existingAdmin.email}`);
      console.log(`   Role: ${existingAdmin.role}`);
      console.log('');
      console.log('If you want to reset the password, please use the change-password API.');
      console.log('='.repeat(60));
      await disconnectDatabase();
      process.exit(0);
    }

    // Password: ADMIN_PASSWORD from .env, or a random one shown once below
    const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url');
    if (password.length < 8) {
      throw new Error('ADMIN_PASSWORD must be at least 8 characters');
    }

    // Create new admin
    const admin = await User.create({
      username: 'admin',
      email: 'admin@college.edu',
      password,
      role: 'admin',
      isActive: true
    });

    console.log('✓ Admin account created successfully!');
    console.log('');
    console.log('='.repeat(60));
    console.log('Admin Credentials:');
    console.log('='.repeat(60));
    console.log('');
    console.log('   Username: admin');
    console.log('   Email: admin@college.edu');
    console.log(process.env.ADMIN_PASSWORD
      ? '   Password: (the ADMIN_PASSWORD from .env)'
      : `   Password: ${password}   <- shown only once, save it now`);
    console.log('   Role: admin');
    console.log('');
    console.log('='.repeat(60));
    console.log('⚠️  IMPORTANT: Change this password after first login!');
    console.log('='.repeat(60));
    console.log('');
    console.log('Login via:');
    console.log('   POST /api/auth/login');
    console.log('   Body: { "username": "admin", "password": "<your password>" }');
    console.log('');

    await disconnectDatabase();
    process.exit(0);
  } catch (error) {
    console.error('Failed to create admin:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

if (require.main === module) {
  createDefaultAdmin();
}

module.exports = { createDefaultAdmin };
