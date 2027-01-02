/**
 * Sign-in screen: brand panel on the left (stacks on top on mobile), form on the right.
 */
import { useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Lock, LogIn, User } from 'lucide-react';
import { Alert, Button, Input, Logo } from '../../components/ui-kit';
import { getHomePath } from '../../config/roles';
import { useAuth } from '../../context/AuthContext';
import { getErrorMessage } from '../../services/api';
import { returnPath } from '../../routes/returnPath';
import LoginScene from './LoginScene';
import './LoginPage.css';

function validate({ username, password }) {
  const errors = {};
  if (!username.trim()) errors.username = 'Enter your username';
  if (!password) errors.password = 'Enter your password';
  return errors;
}

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [values, setValues] = useState({ username: '', password: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const usernameRef = useRef(null);
  const passwordRef = useRef(null);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    // Clear the message for a field as soon as the user fixes it.
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }));
    if (serverError) setServerError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const nextErrors = validate(values);
    setErrors(nextErrors);
    if (nextErrors.username) return usernameRef.current?.focus();
    if (nextErrors.password) return passwordRef.current?.focus();

    setSubmitting(true);
    setServerError('');
    try {
      const user = await login(values.username.trim(), values.password);
      // Back to the page the user was on (only same-site paths), else the role's home page.
      // A page the role can't open is sent to the home page by ProtectedRoute.
      navigate(returnPath(location) || getHomePath(user.role), { replace: true });
    } catch (error) {
      setServerError(getErrorMessage(error));
      setSubmitting(false);
    }
  };

  return (
    <div className="login">
      <div className="login__scene" aria-hidden="true"><LoginScene /></div>
      <aside className="login__brand">
        {/* The animated scene is the full-page background (see LoginScene). */}
        <Logo size="lg" className="login__logo" />
        <div className="login__pitch">
          <p className="login__eyebrow">Warehouse Management System</p>
          <h1 className="login__headline">Streamlined weighment, billing and stock across every godown.</h1>
          <p className="login__tagline">
            Secure access for authorised Claritas Recyclers personnel.
          </p>
        </div>
        <p className="login__footnote">
          © {new Date().getFullYear()} Claritas Recyclers Private Limited. All rights reserved.
        </p>
      </aside>

      <main className="login__panel">
        <div className="login__card">
          <header className="login__header">
            <h2 className="login__title">Welcome back</h2>
            <p className="login__subtitle">Sign in to your account to continue</p>
          </header>

          <form className="login__form" onSubmit={handleSubmit} noValidate>
            {serverError && <Alert tone="danger">{serverError}</Alert>}

            <Input
              ref={usernameRef}
              label="Username"
              name="username"
              icon={User}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Enter your username"
              value={values.username}
              onChange={handleChange}
              error={errors.username}
              disabled={submitting}
              autoFocus
            />

            <Input
              ref={passwordRef}
              label="Password"
              name="password"
              type="password"
              icon={Lock}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={values.password}
              onChange={handleChange}
              error={errors.password}
              disabled={submitting}
            />

            <Button type="submit" size="lg" icon={LogIn} iconPosition="right" fullWidth loading={submitting}>
              {submitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
          <p className="login__help">Having trouble signing in? Contact your system administrator.</p>
        </div>
      </main>
    </div>
  );
}

