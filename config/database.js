const mongoose = require('mongoose');

// MongoDB connection state
let isConnected = false;

/**
 * Connect to MongoDB database
 */
async function connectDatabase() {
  try {
    if (isConnected) {
      console.log('Database already connected');
      return mongoose.connection;
    }

    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/timetable-system';
    
    console.log('Connecting to MongoDB...');
    
    await mongoose.connect(mongoUri);

    isConnected = true;
    console.log('✓ MongoDB connected successfully');
    
    // Handle connection events
    mongoose.connection.on('error', (err) => {
      console.error('MongoDB connection error:', err);
      isConnected = false;
    });

    mongoose.connection.on('disconnected', () => {
      console.log('MongoDB disconnected');
      isConnected = false;
    });

    return mongoose.connection;
  } catch (error) {
    console.error('Error connecting to MongoDB:', error.message);
    throw error;
  }
}

/**
 * Disconnect from MongoDB
 */
async function disconnectDatabase() {
  try {
    if (isConnected) {
      await mongoose.disconnect();
      isConnected = false;
      console.log('MongoDB disconnected');
    }
  } catch (error) {
    console.error('Error disconnecting from MongoDB:', error.message);
    throw error;
  }
}

/**
 * Check if database is connected
 */
function isDatabaseConnected() {
  return isConnected && mongoose.connection.readyState === 1;
}

module.exports = {
  connectDatabase,
  disconnectDatabase,
  isDatabaseConnected
};
