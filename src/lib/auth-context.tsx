import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase, getProfile, updateProfile, Profile as SupabaseProfile } from './supabase';
import { Session, User, AuthError } from '@supabase/supabase-js';

// A password-reset email signs the person in with a recovery session carried
// in the URL (…type=recovery). If Supabase sends them somewhere other than the
// reset form (its Site URL, when the redirect isn't allow-listed), we still
// take them there. Read at import time, before supabase-js clears the URL.
const LANDED_FROM_RESET_LINK =
  typeof window !== 'undefined' && /(?:^|[#?&])type=recovery(?:&|$)/.test(window.location.hash + window.location.search);

function onResetForm(): boolean {
  return typeof window !== 'undefined' && window.location.pathname === '/reset-password';
}

interface AuthUser extends User {
  profile?: SupabaseProfile;
}

interface AuthContextType {
  user: AuthUser | null;
  profile: SupabaseProfile | null;
  session: Session | null;
  loading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  register: (email: string, password: string, userData: { name: string; partner_name?: string }) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  updateUserProfile: (profileData: Partial<SupabaseProfile>) => Promise<boolean>;
  updateProfile: (profileData: Partial<SupabaseProfile>) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function isStaleSessionError(error: unknown): boolean {
  if (!(error instanceof AuthError)) return false;
  return /refresh token/i.test(error.message) || /invalid session/i.test(error.message);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<SupabaseProfile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const clearLocalAuthState = () => {
    setUser(null);
    setProfile(null);
    setSession(null);
  };

  const recoverFromStaleSession = async (source: string, authError?: unknown) => {
    if (authError) {
      console.warn(`Clearing stale Supabase session from ${source}:`, authError);
    }

    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch (signOutError) {
      console.warn(`Local Supabase sign-out failed during ${source}:`, signOutError);
    } finally {
      clearLocalAuthState();
      setError(null);
      setLoading(false);
    }
  };

  // Initial session and user fetch
  useEffect(() => {
    let cancelled = false;
    let signOutTimer: ReturnType<typeof setTimeout> | null = null;

    // Subscribe before reading the initial session so the listener exists on
    // every path (including stale-session recovery) and is torn down on unmount.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      if (cancelled) return;

      // Skip INITIAL_SESSION — handled by getSession() below
      if (event === 'INITIAL_SESSION') return;

      // A reset link opened on another page: go to the form to set a new password.
      if (event === 'PASSWORD_RECOVERY' && !onResetForm()) {
        window.location.replace('/reset-password');
        return;
      }

      // Cancel any pending sign-out if a new session arrives
      if (signOutTimer) {
        clearTimeout(signOutTimer);
        signOutTimer = null;
      }

      setSession(newSession);

      // TOKEN_REFRESHED only swaps the token, so don't re-query the profile.
      // Re-querying fed a loop when a device clock runs ahead: each fresh token
      // looks expired, so the query refreshed again, which fired this again —
      // 30 refreshes in 2s, a 429, and a lost reset session (2026-12-01).
      if (event === 'SIGNED_IN') {
        if (newSession?.user) {
          // Never await Supabase calls inside this callback: supabase-js runs it
          // while holding its auth lock, so a query here waits on the lock and
          // the lock waits on this callback — every later Supabase call in the
          // tab hangs (seen after the hourly token refresh). Defer instead.
          const authUser = newSession.user;
          setTimeout(() => {
            if (!cancelled) fetchUserData(authUser);
          }, 0);
        }
      } else if (event === 'SIGNED_OUT') {
        // Debounce: Supabase fires SIGNED_OUT → SIGNED_IN during token
        // refresh. Wait briefly to see if SIGNED_IN follows before clearing state.
        signOutTimer = setTimeout(() => {
          setUser(null);
          setProfile(null);
          signOutTimer = null;
        }, 500);
      } else if (!newSession && event === 'USER_UPDATED') {
        clearLocalAuthState();
      }
    });

    async function getInitialSession() {
      setLoading(true);

      const { data: { session: initialSession }, error: sessionError } = await supabase.auth.getSession();
      if (cancelled) return;

      if (sessionError) {
        if (isStaleSessionError(sessionError)) {
          await recoverFromStaleSession('initial_session', sessionError);
          return;
        }

        console.error('Error getting session:', sessionError);
        setError(sessionError.message);
        clearLocalAuthState();
        setLoading(false);
        return;
      }

      if (initialSession && LANDED_FROM_RESET_LINK && !onResetForm()) {
        // The recovery session is saved; the reset form picks it up.
        window.location.replace('/reset-password');
        return;
      }

      if (initialSession) {
        setSession(initialSession);
        await fetchUserData(initialSession.user);
      }

      if (!cancelled) setLoading(false);
    }

    getInitialSession().catch((err) => {
      console.error('Initial session load failed:', err);
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
      if (signOutTimer) clearTimeout(signOutTimer);
      subscription.unsubscribe();
    };
    // Mount-only: the helpers used here only call stable state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch user profile data
  async function fetchUserData(authUser: User) {
    if (!authUser?.id) return;

    try {
      // Fetch user profile
      const userProfile = await getProfile(authUser.id);
      
      if (userProfile) {
        // Create enhanced user object with profile
        const enhancedUser = {
          ...authUser,
          profile: userProfile
        };

        setUser(enhancedUser);
        setProfile(userProfile);
      } else {
        // Profile may not exist yet (trigger may still be running).
        // Set user without profile — it will be picked up on next auth event.
        setUser(authUser);
      }
    } catch (err) {
      console.error('Error fetching user data:', err);
      setUser(authUser);
    }
  }

  // Login with email and password
  const login = async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
    setLoading(true);
    setError(null);
    
    try {
      // Sign in with Supabase
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password
      });
      
      if (signInError) {
        setError(signInError.message);
        console.error('Login error:', signInError);
        setLoading(false);
        return { success: false, error: signInError.message };
      }

      // Fetch user profile if sign-in successful
      if (data.user) {
        await fetchUserData(data.user);
      }
      
      setLoading(false);
      return { success: true };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred during login';
      setError(errorMessage);
      console.error('Login error:', err);
      setLoading(false);
      return { success: false, error: errorMessage };
    }
  };

  // Register a new user
  const register = async (
    email: string, 
    password: string, 
    userData: { name: string; partner_name?: string }
  ): Promise<{ success: boolean; error?: string }> => {
    setLoading(true);
    setError(null);
    
    try {
      // Sign up with Supabase
      // Names travel with the sign-up itself, so the database trigger stores
      // them even when email confirmation means there is no session yet
      // (the profile write below can't run without one).
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: userData.name?.trim() || undefined,
            partner_name: userData.partner_name?.trim() || undefined,
          },
        },
      });
      
      if (signUpError) {
        setError(signUpError.message);
        console.error('Registration error:', signUpError);
        setLoading(false);
        return { success: false, error: signUpError.message };
      }

      // Create user profile if sign-up successful
      if (data.user) {
        const newProfile: Partial<SupabaseProfile> & { id: string } = {
          id: data.user.id,
          name: userData.name,
          partner_name: userData.partner_name,
          email: data.user.email || '',
          created_at: new Date().toISOString(),
        } as any;

        const profileSuccess = await updateProfile(newProfile);
        
        if (profileSuccess) {
          // Get the complete profile
          const createdProfile = await getProfile(data.user.id);
          
          if (createdProfile) {
            // Create enhanced user object with profile
            const enhancedUser = {
              ...data.user,
              profile: createdProfile
            };
            
            setUser(enhancedUser);
            setProfile(createdProfile);
          } else {
            setUser(data.user);
          }
        } else {
          // Still set the user even if profile creation failed
          setUser(data.user);
          console.error('Failed to create user profile');
        }
      }
      
      setLoading(false);
      return { success: true };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred during registration';
      setError(errorMessage);
      console.error('Registration error:', err);
      setLoading(false);
      return { success: false, error: errorMessage };
    }
  };

  // Logout
  const logout = async () => {
    setLoading(true);
    
    try {
      const { error } = await supabase.auth.signOut();
      
      if (error) {
        console.error('Logout error:', error);
      }
      
      clearLocalAuthState();
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      setLoading(false);
    }
  };

  // Update user profile - Keeping the old method for backward compatibility
  const updateUserProfile = async (profileData: Partial<SupabaseProfile>): Promise<boolean> => {
    return updateProfileImpl(profileData);
  };
  
  // New method with clearer naming
  const updateProfileMethod = async (profileData: Partial<SupabaseProfile>): Promise<boolean> => {
    return updateProfileImpl(profileData);
  };
  
  // Implementation of profile update
  const updateProfileImpl = async (profileData: Partial<SupabaseProfile>): Promise<boolean> => {
    if (!user?.id) {
      setError('You must be logged in to update your profile');
      return false;
    }
    
    setLoading(true);
    
    try {
      const updateData = {
        ...profileData,
        id: user.id,
        updated_at: new Date().toISOString()
      };
      
      const success = await updateProfile(updateData);
      
      if (success) {
        // Fetch updated profile
        const updatedProfile = await getProfile(user.id);
        
        if (updatedProfile) {
          // Update local state
          setProfile(updatedProfile);
          setUser(current => current ? { ...current, profile: updatedProfile } : null);
        }
        
        setLoading(false);
        return true;
      } else {
        console.error('Failed to update profile');
        setError('Failed to update profile');
        setLoading(false);
        return false;
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred while updating profile';
      setError(errorMessage);
      console.error('Profile update error:', err);
      setLoading(false);
      return false;
    }
  };

  // Check for and update streak count (call this when user completes an activity)
  const checkAndUpdateStreak = async () => {
    if (!user?.id || !profile) return;

    try {
      const today = new Date();
      const lastActivity = (profile as any).last_daily_activity ? new Date((profile as any).last_daily_activity) : null;
      
      // Initialize or update streak count
      let newStreakCount = profile.streak_count || 0;
      
      if (!lastActivity) {
        // First activity ever - start streak at 1
        newStreakCount = 1;
      } else {
        // Calculate days between last activity and today
        const timeDiff = today.getTime() - lastActivity.getTime();
        const daysDiff = Math.floor(timeDiff / (1000 * 3600 * 24));
        
        if (daysDiff === 0) {
          // Already did an activity today, no streak change
        } else if (daysDiff === 1) {
          // Consecutive day - increase streak
          newStreakCount += 1;
        } else if (daysDiff > 1) {
          // Streak broken - reset to 1
          newStreakCount = 1;
        }
      }
      
      // Update profile with new streak and last activity date
      await updateProfileImpl({
        streak_count: newStreakCount,
        last_daily_activity: today.toISOString()
      } as any);
      
    } catch (err) {
      console.error('Error updating streak:', err);
    }
  };

  const contextValue: AuthContextType = {
    user,
    profile,
    session,
    loading,
    error,
    login,
    register,
    logout,
    updateUserProfile,
    updateProfile: updateProfileMethod
  };

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
} 
