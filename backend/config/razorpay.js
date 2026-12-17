import Razorpay from 'razorpay';

let razorpayInstance = null;

export const isRazorpayConfigured = () => {
  return Boolean(
    process.env.RAZORPAY_KEY_ID &&
    process.env.RAZORPAY_KEY_SECRET
  );
};

export const getRazorpayInstance = () => {
  if (!isRazorpayConfigured()) {
    throw new Error(
      'Razorpay is not configured. Please add your API credentials.'
    );
  }

  if (!razorpayInstance) {
    razorpayInstance = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
  }

  return razorpayInstance;
};

export default getRazorpayInstance;