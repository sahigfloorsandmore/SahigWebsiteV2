// Serves the website and the lead center. Settings come from environment variables, see .env.example.
import { createServer } from './lib/app.js';
const port = process.env.PORT || 3000;
createServer(process.env).listen(port, () => console.log(`sahig.ca is running on port ${port}`));
