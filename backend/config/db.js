import mongoose from 'mongoose';

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    console.log('MongoDB Connected Successfully!');
  } catch (error) {
    console.error('MongoDB Connection Failed!');
    console.error('Error Name:', error.name);
    console.error('Error Message:', error.message);

    if (error.reason?.servers) {
      for (const [address, server] of error.reason.servers) {
        console.error('\nServer:', address);
        console.error('Server Error:', server.error?.name);
        console.error('Server Message:', server.error?.message);
      }
    }

    process.exit(1);
  }
};

export default connectDB;