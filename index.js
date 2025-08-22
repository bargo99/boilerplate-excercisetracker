
require('dotenv').config();


const express = require('express');
const app = express();


const cors = require('cors');


const mongoose = require('mongoose');

const urlparser = require('url');
const dns = require('dns');


mongoose.connect(process.env.MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(() => console.log('✅ MongoDB connected successfully! Your data foundation is solid.'))
  .catch(err => console.error('❌ MongoDB connection error:', err.message));


const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true }
});

const exerciseSchema = new mongoose.Schema({
  description: { type: String, required: true },
  duration: { type: Number, required: true },
  date: { type: Date, default: Date.now } 
});

userSchema.add({
  log: [exerciseSchema] 
});

const User = mongoose.model('User', userSchema);


const port = process.env.PORT || 3000;

// Middleware setup:
app.use(cors()); // Enable CORS for all routes
app.use(express.json()); // Parse JSON-formatted request bodies
app.use(express.urlencoded({ extended: true })); // Parse URL-encoded request bodies (from HTML forms)

// Serve static files from the 'public' directory.
app.use('/public', express.static(`${process.cwd()}/public`));

// Define the root route. Sends the 'index.html' file.
app.get('/', function(req, res) {
  res.sendFile(process.cwd() + '/views/index.html');
});


app.post('/api/users', async (req, res) => {
  const { username } = req.body;

  // 1. Input Validation: Check if username is provided.
  if (!username) {
    return res.status(400).json({ error: 'Username is required.' });
  }

  try {
    // 2. Check for existing user: Prevent duplicate usernames as per FreeCodeCamp requirement.
    const existingUser = await User.findOne({ username });
    if (existingUser) {
      // If user already exists, return their details
      return res.json({ _id: existingUser._id, username: existingUser.username });
    }

    // 3. Create a new user: If username is unique, save it to the database.
    const newUser = await User.create({ username });
    
    // 4. Send Response: Return the newly created user's ID and username.
    // Matches FreeCodeCamp expected output for user creation.
    res.json({ _id: newUser._id, username: newUser.username });

  } catch (error) {
    // 5. Error Handling: Catch any database or server errors.
    console.error('Error creating user:', error.message);
    // For Mongoose unique errors, you might want a more specific message:
    if (error.code === 11000) { // MongoDB duplicate key error code
        return res.status(409).json({ error: 'Username already exists.' });
    }
    res.status(500).json({ error: 'Could not create user due to server error.' });
  }
});

app.get('/api/users', async (req, res) => {
  try {
    const users = await User.find({}, 'username _id'); 
    
    res.json(users);

  } catch (error) {
    console.error('Error fetching all users:', error.message);
    res.status(500).json({ error: 'Could not retrieve users.' });
  }
});


app.post('/api/users/:_id/exercises', async (req, res) => {
  const { _id } = req.params; 
  const { description, duration, date } = req.body; // Get exercise details from request body

  if (!description || !duration) {
    return res.status(400).json({ error: 'Description and duration are required.' });
  }
  if (isNaN(Number(duration))) {
    return res.status(400).json({ error: 'Duration must be a number.' });
  }

  try {
    
    const user = await User.findById(_id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const exerciseDate = date ? new Date(date) : new Date();

    if (isNaN(exerciseDate.getTime())) {
      return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD or a valid date string.' });
    }

    const newExercise = {
      description,
      duration: Number(duration), // Ensure duration is stored as a number
      date: exerciseDate
    };

    user.log.push(newExercise);

    await user.save();

    res.json({
      _id: user._id,
      username: user.username,
      description: newExercise.description,
      duration: newExercise.duration,
      // Format date as "Mon Jan 01 1990" using toDateString() as required.
      date: newExercise.date.toDateString() 
    });

  } catch (error) {
    console.error('Error adding exercise:', error.message);
    res.status(500).json({ error: 'Could not add exercise due to server error.' });
  }
});


app.get('/api/users/:_id/logs', async (req, res) => {
  const { _id } = req.params; // Get user ID from URL parameters
  const { from, to, limit } = req.query; // Get optional query parameters

  try {
    const user = await User.findById(_id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    let filteredLog = user.log;

    if (from) {
      const fromDate = new Date(from);
      // Validate the 'from' date format
      if (isNaN(fromDate.getTime())) {
        return res.status(400).json({ error: 'Invalid "from" date format.' });
      }
      // Filter for exercises on or after the 'from' date
      filteredLog = filteredLog.filter(exercise => exercise.date.getTime() >= fromDate.getTime());
    }

    if (to) {
      const toDate = new Date(to);
      // Validate the 'to' date format
      if (isNaN(toDate.getTime())) {
        return res.status(400).json({ error: 'Invalid "to" date format.' });
      }
      toDate.setHours(23, 59, 59, 999);
      filteredLog = filteredLog.filter(exercise => exercise.date.getTime() <= toDate.getTime());
    }

    if (limit) {
      const parsedLimit = Number(limit);
      if (isNaN(parsedLimit) || parsedLimit <= 0) {
        return res.status(400).json({ error: 'Limit must be a positive number.' });
      }
      // Use slice to limit the number of entries
      filteredLog = filteredLog.slice(0, parsedLimit);
    }

    const formattedLog = filteredLog.map(exercise => ({
      description: exercise.description,
      duration: exercise.duration,
      date: exercise.date.toDateString() // Format date for each log entry
    }));

    res.json({
      _id: user._id,
      username: user.username,
      count: formattedLog.length, // Count of exercises AFTER filtering/limiting
      log: formattedLog
    });

  } catch (error) {
    console.error('Error fetching exercise log:', error.message);
    res.status(500).json({ error: 'Could not fetch exercise log due to server error.' });
  }
});


app.listen(port, function() {
  console.log(`🚀 Your Exercise Tracker Microservice is running on port ${port}!`);
});
