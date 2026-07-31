const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// Routes
// Serve Login Page as the default route
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// Dummy Login API
app.post('/api/login', (req, res) => {
    const { username, role } = req.body;
    
    // For demonstration, accept any username and password
    // In a real application, you would query the database here.
    
    console.log(`[AUTH] User '${username}' logged in as '${role}'`);
    
    // Simulate a slight network delay
    setTimeout(() => {
        res.json({ success: true, redirect: '/dashboard.html' });
    }, 1000);
});

// Start Server
app.listen(PORT, () => {
    console.log(`\n=================================================`);
    console.log(`🚀 HIMS Server is running on http://localhost:${PORT}`);
    console.log(`=================================================\n`);
});
