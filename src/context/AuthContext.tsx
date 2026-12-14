
'use client';

import React, { createContext, useState, useEffect, ReactNode, useCallback } from 'react';
import { onAuthStateChanged, User as FirebaseUser, signOut } from 'firebase/auth';
import { 
  doc, 
  onSnapshot, 
  getDocs, 
  query, 
  collection, 
  limit, 
  setDoc, 
  serverTimestamp 
} from 'firebase/firestore';
import { useAuth as useFirebaseAuth } from '@/firebase';
import { useFirestore } from '@/firebase';
import { User, userFromDoc } from '@/lib/user';
import { defaultPermissions, availablePermissions, isPermissionGranted } from '@/lib/permissions';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';

interface AuthContextType {
  user: User | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  hasPermission: (permissionId: string) => boolean;
  hasAnyPermission: (permissionIds: string[]) => boolean;
}

export const AuthContext = createContext<AuthContextType>({
  user: null,
  firebaseUser: null,
  loading: true,
  hasPermission: () => true,
  hasAnyPermission: () => true,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const auth = useFirebaseAuth();
  const db = useFirestore();
  const [user, setUser] = useState<User | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);

  // Hydrate cached user immediately on mount for instant offline/online section opening
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('topgrade_cached_auth_user_v1');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && parsed.uid) {
            setUser(parsed);
            setLoading(false);
          }
        }
      } catch {}
    }
    const timer = setTimeout(() => {
      setLoading(false);
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!auth || !db) return;

    let unsubscribeSnapshot: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);

      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
      }

      if (fbUser) {
        const userDocRef = doc(db, 'users', fbUser.uid);
        
        // Mark user online immediately on session init
        setDoc(userDocRef, {
          isOnline: true,
          lastActiveAt: serverTimestamp(),
          lastLoginAt: serverTimestamp()
        }, { merge: true }).catch(() => {});

        // Keep presence alive with a 5-minute heartbeat to drastically conserve Firestore write quota
        const heartbeatInterval = setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
            setDoc(userDocRef, {
              isOnline: true,
              lastActiveAt: serverTimestamp()
            }, { merge: true }).catch(() => {});
          }
        }, 300000);

        const handleVisibility = () => {
          if (document.visibilityState === 'visible') {
            setDoc(userDocRef, {
              isOnline: true,
              lastActiveAt: serverTimestamp()
            }, { merge: true }).catch(() => {});
          }
        };

        const handleUnload = () => {
          setDoc(userDocRef, {
            isOnline: false,
            lastActiveAt: serverTimestamp()
          }, { merge: true }).catch(() => {});
        };

        if (typeof window !== 'undefined') {
          window.addEventListener('visibilitychange', handleVisibility);
          window.addEventListener('beforeunload', handleUnload);
        }

        const docUnsub = onSnapshot(userDocRef, async (docSnap) => {
          if (docSnap.exists()) {
            const userData = userFromDoc(docSnap);
            // Super Admin Bypass
            if (fbUser.email?.toLowerCase() === 'dlswf.roy@gmail.com') {
              userData.role = 'admin';
              userData.permissions = availablePermissions.map(p => p.id);
            }
            
            if (typeof window !== 'undefined') {
              try {
                localStorage.setItem('topgrade_cached_auth_user_v1', JSON.stringify(userData));
              } catch {}
            }
            setUser(prev => {
                // Prevent unnecessary global re-renders if core permission data hasn't changed
                // This stops the "flicker/reload" caused by heartbeat timestamp updates
                if (prev && 
                    prev.role === userData.role && 
                    prev.uid === userData.uid &&
                    JSON.stringify(prev.permissions) === JSON.stringify(userData.permissions) &&
                    JSON.stringify(prev.marksPermissions) === JSON.stringify(userData.marksPermissions)
                ) {
                    return prev;
                }
                return userData;
            });
            setLoading(false);
          } else {
            // Do NOT force sign out on missing document (avoids kicking user out on quota exceed or transient network issues)
            console.warn("User document not found in Firestore for UID:", fbUser.uid);
            setUser(prev => prev || {
              uid: fbUser.uid,
              email: fbUser.email || '',
              displayName: fbUser.displayName || 'ব্যবহারকারী',
              role: fbUser.email?.toLowerCase() === 'dlswf.roy@gmail.com' ? 'admin' : 'viewer',
              permissions: fbUser.email?.toLowerCase() === 'dlswf.roy@gmail.com' ? defaultPermissions.admin : defaultPermissions.teacher,
              marksPermissions: {},
              isOnline: true
            } as any);
            setLoading(false);
          }
        }, async (error) => {
            console.error("Auth Snapshot Error:", error);
            setLoading(false);
        });

        unsubscribeSnapshot = () => {
          docUnsub();
          clearInterval(heartbeatInterval);
          if (typeof window !== 'undefined') {
            window.removeEventListener('visibilitychange', handleVisibility);
            window.removeEventListener('beforeunload', handleUnload);
          }
        };
      } else {
        if (typeof window !== 'undefined') {
          try {
            localStorage.removeItem('topgrade_cached_auth_user_v1');
          } catch {}
        }
        setUser(null);
        setLoading(false);
      }
    });

    return () => {
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
      }
      unsubscribeAuth();
    };
  }, [auth, db]);

  const hasPermission = useCallback((permissionId: string): boolean => {
    if (!firebaseUser && !user) {
      return false;
    }
    if (user?.role === 'admin' || firebaseUser?.email?.toLowerCase() === 'dlswf.roy@gmail.com') return true;
    return isPermissionGranted(user?.permissions, permissionId);
  }, [user, firebaseUser]);

  const hasAnyPermission = useCallback((permissionIds: string[]): boolean => {
    if (!firebaseUser && !user) return false;
    if (user?.role === 'admin' || firebaseUser?.email?.toLowerCase() === 'dlswf.roy@gmail.com') return true;
    return permissionIds.some(id => isPermissionGranted(user?.permissions, id));
  }, [user, firebaseUser]);

  return (
    <AuthContext.Provider value={{ user, firebaseUser, loading, hasPermission, hasAnyPermission }}>
      {children}
    </AuthContext.Provider>
  );
}
