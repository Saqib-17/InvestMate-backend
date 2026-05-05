import mongoose from 'mongoose';

const connectDB = async () => {
    try {
        const conn = await mongoose.connect(process.env.MONGODB_URI, {
            serverSelectionTimeoutMS: 30000,
            connectTimeoutMS: 30000,
        });
        console.log(`Connected To MongoDB Database ${conn.connection.host}`);
        return conn;
    } catch (error) {
        console.error(`Error in MongoDB Connection: ${error.message}`);
        // Consider process.exit(1) here for critical failure in entry point, 
        // but for now keeping it safe as per "No Logic Change" (original just threw)
        throw error;
    }
};

export default connectDB;
