import express from 'express'
import { login, logout, register, sendVerifyOtp, verifyEmail, isAuthenticated, sendResetPasswordOtp, resetPassword, googleLogin} from '../controllers/authController.js'
import { userAuthAllowUnverified } from '../middleware/userAuth.js'

const authRouter = express.Router();

authRouter.post('/register', register);
authRouter.post('/login', login);
authRouter.post('/logout', logout);
authRouter.post('/send-verify-otp', userAuthAllowUnverified, sendVerifyOtp);
authRouter.post('/verify-email', userAuthAllowUnverified, verifyEmail);
authRouter.post('/is-authenticated', userAuthAllowUnverified, isAuthenticated);
authRouter.post('/send-reset-otp', sendResetPasswordOtp);
authRouter.post('/reset-password', resetPassword);
authRouter.post('/google', googleLogin);

export default authRouter;