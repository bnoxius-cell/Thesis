import { useState, useRef, useEffect } from "react";
import axios from "axios";
import "../../App.css";
import "../../styles/pages/auth.css";
import { toast } from "react-toastify";
import { useAuth } from "./AuthContext";
import { GoogleLogin } from '@react-oauth/google';
import { Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTheme } from '../../context/ThemeContext';
import BusySpinner from "@/shared/ui/BusySpinner";
import AuthShowcase, { AuthBackdrop } from "../../components/auth/AuthShowcase";
import SignUpConsentDialog from "@/features/legal/SignUpConsentDialog";
import Logo from '../../assets/logo.png';

const RESEND_COOLDOWN_SECONDS = 180;
const OTP_LENGTH = 6;

// A labelled input with a decorative icon inside its left edge. `className` adds to the wrapper
// (the password field passes `password-field` for its show/hide button); `trailing` goes after the input.
const IconField = ({ Icon, label, className = '', trailing, children }) => (
  <label>
    {label}
    <div className={`auth-field ${className}`.trim()}>
      <Icon className="auth-field-icon" size={20} aria-hidden="true" />
      {children}
      {trailing}
    </div>
  </label>
);

// The address inside a Google ID token, only to name it in the consent dialog (the server verifies the
// token itself). Undefined when the token can't be read.
const googleEmail = (credential) => {
  try {
    const payload = credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).email;
  } catch {
    return undefined;
  }
};

// Navigation to /home is left to the route guard in App.jsx: it redirects as soon as
// isLoggedin flips, and an extra navigate() here competed with it.
// The page frame: just the layout classes the sign-in styles hang on.
const AuthFrame = ({ children }) => (
  <div className="app auth-layout">
    <main id="main" className="auth-page">{children}</main>
  </div>
);

const AuthPage = () => {
  const { theme } = useTheme();
  const [authMode, setAuthMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  // The sign-up consent dialog: null, { google: false } for the form, or { google: true, credential, email }.
  // The Google credential only lives here, in memory, until the student agrees or cancels.
  const [consent, setConsent] = useState(null);

  const [otp, setOtp] = useState(Array(OTP_LENGTH).fill(''));
  const inputRefs = useRef([]);
  const [resendTimer, setResendTimer] = useState(0);

  const { backendUrl, login, register, googleLogin, logout, setIsLoggedin, getUserData, userData, loading } = useAuth();

  // Countdown timer for OTP resend
  useEffect(() => {
    let interval;
    if (resendTimer > 0) {
      interval = setInterval(() => setResendTimer(prev => prev - 1), 1000);
    }
    return () => clearInterval(interval);
  }, [resendTimer]);

  // Returning with a signed-up-but-unverified session: go straight to the verify step.
  // No code was sent on this visit, so Resend stays available. Runs once, after the
  // initial auth check, so it doesn't fight the login/register handlers below.
  const initialCheckDone = useRef(false);
  useEffect(() => {
    if (loading || initialCheckDone.current) return;
    initialCheckDone.current = true;
    if (userData?.isAccountVerified === false) setAuthMode('verify');
  }, [loading, userData]);

  const startVerifyStep = (otpSent) => {
    setOtp(Array(OTP_LENGTH).fill(''));
    setAuthMode('verify');
    // Only lock Resend if a code actually went out; otherwise the user needs it right away.
    setResendTimer(otpSent ? RESEND_COOLDOWN_SECONDS : 0);
  };

  // OTP handlers
  const fillOtp = (digits, startIndex) => {
    const newOtp = [...otp];
    for (let i = 0; i < digits.length && startIndex + i < OTP_LENGTH; i++) {
      newOtp[startIndex + i] = digits[i];
    }
    setOtp(newOtp);
    inputRefs.current[Math.min(startIndex + digits.length, OTP_LENGTH - 1)]?.focus();
  };

  const handleOtpChange = (e, index) => {
    const digits = e.target.value.replace(/\D/g, '');
    // More than one digit at once means the browser autofilled the whole code.
    if (digits.length > 1) {
      fillOtp(digits.slice(0, OTP_LENGTH), digits.length >= OTP_LENGTH ? 0 : index);
      return;
    }
    const newOtp = [...otp];
    newOtp[index] = digits;
    setOtp(newOtp);
    if (digits && index < OTP_LENGTH - 1) inputRefs.current[index + 1].focus();
  };

  const handleOtpKeyDown = (e, index) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      inputRefs.current[index - 1].focus();
    }
  };

  const handleOtpPaste = (e, index) => {
    e.preventDefault();
    // Codes copied from an email often carry spaces or a trailing newline.
    const digits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!digits) return;
    // A full code always fills from the first box, whichever box it was pasted into.
    fillOtp(digits, digits.length === OTP_LENGTH ? 0 : index);
  };

  const onVerifySubmit = async (e) => {
    e.preventDefault();
    const otpCode = otp.join('');
    if (otpCode.length !== OTP_LENGTH) {
      toast.error('Please enter the full 6-digit code.');
      return;
    }
    setBusy(true);
    try {
      const { data } = await axios.post(`${backendUrl}/api/auth/verify-email`, { otp: otpCode }, { withCredentials: true });
      if (data.success) {
        toast.success(data.message);
        await getUserData();
        setIsLoggedin(true);
      } else {
        toast.error(data.message);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendTimer > 0 || busy) return;
    setBusy(true);
    try {
      const { data } = await axios.post(`${backendUrl}/api/auth/send-verify-otp`, {}, { withCredentials: true });
      if (data.success) {
        toast.success('We sent you a new code.');
        setOtp(Array(OTP_LENGTH).fill(''));
        setResendTimer(RESEND_COOLDOWN_SECONDS);
      } else {
        toast.error(data.message);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to resend the code');
    } finally {
      setBusy(false);
    }
  };

  // Drops the unverified session cookie too; otherwise a reload lands right back on the verify step.
  const handleBackToLogin = async () => {
    setBusy(true);
    await logout({ silent: true });
    setBusy(false);
    setOtp(Array(OTP_LENGTH).fill(''));
    setResendTimer(0);
    setAuthMode('login');
  };

  // Forgot password: ask for a code by email, then set a new password with it.
  const sendResetCode = async (e) => {
    e?.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      toast.error('Enter the email you signed up with.');
      return;
    }
    if (resendTimer > 0 || busy) return;
    setBusy(true);
    try {
      const { data } = await axios.post(`${backendUrl}/api/auth/send-reset-otp`, { email: normalizedEmail });
      if (data.success) {
        toast.success('We sent a code to your email.');
        setOtp(Array(OTP_LENGTH).fill(''));
        setPassword('');
        setConfirmPassword('');
        setResendTimer(RESEND_COOLDOWN_SECONDS);
        setAuthMode('reset');
      } else {
        toast.error(data.message || "We couldn't send a code. Try again.");
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "We couldn't send a code. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const onResetSubmit = async (e) => {
    e.preventDefault();
    const otpCode = otp.join('');
    if (otpCode.length !== OTP_LENGTH) {
      toast.error('Please enter the full 6-digit code.');
      return;
    }
    if (password.length < 8) {
      toast.error('Your new password needs at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      toast.error("Those two passwords don't match.");
      return;
    }
    setBusy(true);
    try {
      const { data } = await axios.post(`${backendUrl}/api/auth/reset-password`, {
        email: email.trim().toLowerCase(), otp: otpCode, password,
      });
      if (data.success) {
        toast.success('Password changed. Sign in with your new one.');
        setPassword('');
        setConfirmPassword('');
        setOtp(Array(OTP_LENGTH).fill(''));
        setResendTimer(0);
        setAuthMode('login');
      } else {
        toast.error(data.message || "That didn't work. Try again.");
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const goTo = (mode) => {
    setPassword('');
    setConfirmPassword('');
    setResendTimer(0);
    setAuthMode(mode);
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    if (!credentialResponse?.credential) {
      toast.error('Google Login Failed');
      return;
    }
    const { needsConsent } = await googleLogin(credentialResponse.credential);
    if (needsConsent) {
      setConsent({ google: true, credential: credentialResponse.credential, email: googleEmail(credentialResponse.credential) });
    }
  };

  // The account is only made here, after the consent dialog. Either way the dialog closes: a refused
  // sign-up toasts why and leaves the form as it was, and the Google credential is dropped.
  const createAccount = async () => {
    setBusy(true);
    try {
      if (consent.google) {
        await googleLogin(consent.credential, { acceptedTerms: true, acceptedPledge: true });
        setConsent(null);
        return;
      }
      const result = await register(name.trim(), email.trim().toLowerCase(), password, acceptedTerms, true);
      setConsent(null);
      if (result.success && result.needsVerification) startVerifyStep(result.otpSent);
    } finally {
      setBusy(false);
    }
  };

  const onSubmitHandler = async (e) => {
    e.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    if (authMode === 'register' && !acceptedTerms) {
      toast.error('Please agree to the Terms of Service and Privacy Policy to create an account.');
      return;
    }
    if (authMode === 'register') {
      setConsent({ google: false });
      return;
    }
    setBusy(true);
    try {
      const result = await login(normalizedEmail, password, rememberMe);
      if (result.success && result.needsVerification) {
        startVerifyStep(result.otpSent);
      }
    } finally {
      setBusy(false);
    }
  };

  const otpRow = (
    <div className="otp-input-row">
      {otp.map((digit, index) => (
        <input
          key={index}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${index + 1} of ${OTP_LENGTH}`}
          maxLength="1"
          value={digit}
          onChange={(e) => handleOtpChange(e, index)}
          onKeyDown={(e) => handleOtpKeyDown(e, index)}
          onPaste={(e) => handleOtpPaste(e, index)}
          // Selecting on focus lets a typed digit replace the one already there.
          onFocus={(e) => e.target.select()}
          ref={(el) => (inputRefs.current[index] = el)}
          className="otp-input"
          required
        />
      ))}
    </div>
  );
  const countdown = `${Math.floor(resendTimer / 60)}:${(resendTimer % 60).toString().padStart(2, '0')}`;

  const passwordInput = (value, onChange, { label, autoComplete, placeholder }) => (
    <IconField
      Icon={Lock}
      label={label}
      className="password-field"
      trailing={(
        <button
          type="button"
          className="password-toggle"
          onClick={() => setShowPassword(v => !v)}
          aria-label={showPassword ? 'Hide password' : 'Show password'}
          aria-pressed={showPassword}
        >
          {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      )}
    >
      <input
        onChange={onChange}
        value={value}
        type={showPassword ? 'text' : 'password'}
        autoComplete={autoComplete}
        minLength={autoComplete === 'new-password' ? 8 : undefined}
        placeholder={placeholder}
        required
      />
    </IconField>
  );

  // "6-digit" never breaks at its hyphen.
  const sixDigit = <span className="auth-nowrap">6-digit</span>;
  const header = {
    login: ['Welcome back', 'Sign in', 'Sign in with your email, or continue with Google.'],
    register: ['Create profile', 'Student signup', 'Sign up with any email, or continue with Google.'],
    verify: ['Verify account', 'Check your email', <>Enter the {sixDigit} code we emailed to {userData?.email || 'your email'}. It's valid for 20 minutes.</>],
    forgot: ['Forgot password', 'Reset your password', <>Enter the email you signed up with and we'll send you a {sixDigit} code. Signed up with Google and never set a password? Use the Google button on the sign-in page, or set a password from Settings once you're in.</>],
    reset: ['Reset password', 'Choose a new password', `Enter the code we emailed to ${email.trim() || 'your email'} and pick a new password. The code is valid for 20 minutes.`],
  }[authMode];

  if (loading) {
    return (
      <AuthFrame>
        <div className="auth-loading">
          <p>Loading...</p>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame>
        <div className="auth-split" id="login">
          <AuthBackdrop />

          <section className="auth-panel">
            <Link to="/" className="logo-link">
              <img src={Logo} alt="" className="logo-svg" />
              <div className="logo-text">Stress<span>Care</span></div>
            </Link>

            <div className="auth-panel-header">
              <span className="panel-kicker">{header[0]}</span>
              <h2>{header[1]}</h2>
              <p>{header[2]}</p>
            </div>

            {authMode === 'verify' ? (
              <form className="auth-form" onSubmit={onVerifySubmit}>
                {otpRow}
                <button type="submit" className="primary-button" disabled={busy} aria-busy={busy}>{busy && <BusySpinner />}
                  {busy ? 'Checking...' : 'Verify email'}
                </button>
                <button
                  type="button"
                  onClick={handleResendOtp}
                  className="ghost-button"
                  disabled={resendTimer > 0 || busy}
                >
                  {resendTimer > 0 ? `Resend code in ${countdown}` : 'Resend code'}
                </button>
              </form>
            ) : authMode === 'forgot' ? (
              <form className="auth-form" onSubmit={sendResetCode}>
                <IconField Icon={Mail} label="Email">
                  <input
                    onChange={e => setEmail(e.target.value)}
                    value={email}
                    type="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="you@example.com"
                    required
                  />
                </IconField>
                <button type="submit" className="primary-button" disabled={busy} aria-busy={busy}>{busy && <BusySpinner />}
                  {busy ? 'Sending...' : 'Send code'}
                </button>
              </form>
            ) : authMode === 'reset' ? (
              <form className="auth-form" onSubmit={onResetSubmit}>
                {otpRow}
                {passwordInput(password, e => setPassword(e.target.value), { label: 'New password', autoComplete: 'new-password', placeholder: 'At least 8 characters' })}
                <IconField Icon={Lock} label="Confirm new password">
                  <input
                    onChange={e => setConfirmPassword(e.target.value)}
                    value={confirmPassword}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Type it again"
                    required
                  />
                </IconField>
                <button type="submit" className="primary-button" disabled={busy} aria-busy={busy}>{busy && <BusySpinner />}
                  {busy ? 'Saving...' : 'Change password'}
                </button>
                <button type="button" className="ghost-button" onClick={sendResetCode} disabled={resendTimer > 0 || busy}>
                  {resendTimer > 0 ? `Send a new code in ${countdown}` : 'Send a new code'}
                </button>
              </form>
            ) : (
              <form className="auth-form" onSubmit={onSubmitHandler}>
                {authMode === 'register' && (
                  <IconField Icon={User} label="Full Name">
                    <input
                      onChange={e => setName(e.target.value)}
                      value={name}
                      type="text"
                      autoComplete="name"
                      placeholder="Juan Dela Cruz"
                      required
                    />
                  </IconField>
                )}
                <IconField Icon={Mail} label="Email">
                  <input
                    onChange={e => setEmail(e.target.value)}
                    value={email}
                    type="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="you@example.com"
                    required
                  />
                </IconField>
                {passwordInput(password, e => setPassword(e.target.value), {
                  label: 'Password',
                  autoComplete: authMode === 'login' ? 'current-password' : 'new-password',
                  placeholder: authMode === 'register' ? 'At least 8 characters' : '••••••••',
                })}
                {authMode === 'login' && (
                  <div className="auth-login-extras">
                    <label className="remember-me" htmlFor="rememberMe">
                      <input id="rememberMe" type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                      Remember me
                    </label>
                    <button type="button" className="link-button" onClick={() => goTo('forgot')}>Forgot password?</button>
                  </div>
                )}
                {authMode === 'register' && (
                  <label className="terms-check">
                    <input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} />
                    <span>
                      I agree to the <Link to="/terms-of-service">Terms of Service</Link> and{' '}
                      <Link to="/privacy-policy">Privacy Policy</Link>.
                    </span>
                  </label>
                )}
                <button type="submit" className="primary-button" disabled={busy} aria-busy={busy}>{busy && <BusySpinner />}
                  {busy
                    ? (authMode === 'login' ? 'Signing in...' : 'Creating account...')
                    : (authMode === 'login' ? 'Sign in' : 'Create account')}
                </button>
              </form>
            )}

            {(authMode === 'login' || authMode === 'register') && (
              <div className="auth-alt">
                <div className="auth-divider">or</div>
                <div className="auth-google">
                  <GoogleLogin
                    onSuccess={handleGoogleSuccess}
                    onError={() => toast.error('Google Login Failed')}
                    text={authMode === 'login' ? 'signin_with' : 'signup_with'}
                    shape="rectangular"
                    theme={theme === 'dark' ? 'filled_black' : 'outline'}
                    containerProps={{ className: 'auth-google-button' }}
                  />
                </div>
              </div>
            )}

            <div className="auth-actions">
              {authMode === 'verify' ? (
                <button type="button" onClick={handleBackToLogin} className="secondary-button" disabled={busy}>
                  Back to sign in
                </button>
              ) : authMode === 'forgot' || authMode === 'reset' ? (
                <button type="button" onClick={() => goTo('login')} className="secondary-button" disabled={busy}>
                  Back to sign in
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => goTo(authMode === 'login' ? 'register' : 'login')}
                  className="secondary-button"
                  disabled={busy}
                >
                  {authMode === 'login' ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
                </button>
              )}
            </div>
            {(authMode === 'login' || authMode === 'register') && (
              <p className="auth-legal-note">
                New to StressCare? With Google, we'll ask you to agree to our{' '}
                <Link to="/terms-of-service">Terms</Link> and <Link to="/privacy-policy">Privacy Policy</Link>{' '}
                before your account is made.
              </p>
            )}
            <p className="auth-support-note">
              Need help? <Link to="/about#contact">See how to reach us</Link>.
            </p>
          </section>

          <AuthShowcase />
        </div>
        {consent && (
          <SignUpConsentDialog
            google={consent.google}
            email={consent.email}
            busy={busy}
            onAgree={createAccount}
            onCancel={() => setConsent(null)}
          />
        )}
    </AuthFrame>
  );
};

export default AuthPage;
