require('dotenv').config();

// Fail fast on missing or weak JWT_SECRET before seeding or listening
require('./middleware/auth');

const seed = require('../database/seed');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  try {
    console.log('Initializing CAMFIX server...');
    await seed();

    const app = createApp();
    return app.listen(PORT, () => {
      console.log(`CAMFIX is running at http://localhost:${PORT}`);
      console.log(`Demo mode: ${process.env.DEMO_MODE === 'true' ? 'enabled' : 'disabled'}`);
    });
  } catch (err) {
    console.error('Failed to start CAMFIX server:', err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = { startServer };
