'use client';

import { useIsMobile } from "@/hooks/use-mobile";
import { useEffect, useState } from "react";
import { onAuthStateChanged } from 'firebase/auth';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { auth, db } from "@/lib/firebase";
import NotificationDialog from "@/components/notification-dialog";
import dynamic from 'next/dynamic';

const MobileDashboard = dynamic(() => import('./mobile-dashboard'), {
  ssr: false,
  loading: () => <div className="p-4 animate-pulse"><div className="h-8 bg-muted rounded w-3/4 mb-4"></div><div className="h-24 bg-muted rounded"></div></div>,
});
const DesktopDashboard = dynamic(() => import('./desktop-dashboard'), {
  ssr: false,
  loading: () => (
    <div className="flex flex-col gap-8">
      <div className="h-12 bg-muted rounded w-1/3 animate-pulse"></div>
      <div className="grid grid-cols-4 gap-4">
        <div className="h-28 bg-muted rounded animate-pulse"></div>
        <div className="h-28 bg-muted rounded animate-pulse"></div>
        <div className="h-28 bg-muted rounded animate-pulse"></div>
        <div className="h-28 bg-muted rounded animate-pulse"></div>
      </div>
      <div className="grid grid-cols-3 gap-4">
        <div className="h-64 bg-muted rounded animate-pulse"></div>
        <div className="h-64 bg-muted rounded animate-pulse"></div>
        <div className="h-64 bg-muted rounded animate-pulse"></div>
      </div>
    </div>
  ),
});

interface AppUser {
  name: string;
  email: string;
  profile: string;
  photoUrl?: string;
  plantId?: string;
}

interface DashboardPageProps {
  onLogout?: () => void;
  user?: AppUser | null;
}

export default function DashboardPage({ onLogout = () => {}, user }: DashboardPageProps) {
  const isMobile = useIsMobile();
  const [appUser, setAppUser] = useState<AppUser | null>(user || null);
  const [loading, setLoading] = useState(!user);
  const [showLoginNotification, setShowLoginNotification] = useState(false);

   useEffect(() => {
    if (user) return; // If user is passed as prop, don't fetch again

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        try {
          const q = query(collection(db, "users"), where("email", "==", currentUser.email));
          const querySnapshot = await getDocs(q);
          if (!querySnapshot.empty) {
            const userDoc = querySnapshot.docs[0].data();
            setAppUser({
                name: userDoc.name,
                email: userDoc.email,
                profile: userDoc.profile,
                photoUrl: userDoc.photoUrl,
                plantId: userDoc.plantId,
            });
          } else {
             setAppUser({
                name: currentUser.displayName || 'Usuário',
                email: currentUser.email!,
                profile: 'Convidado'
             });
          }
        } catch (error) {
          console.error("Erro ao buscar perfil do usuário:", error);
          setAppUser(null);
        }
      }
      setLoading(false);
    });

    const hasSeenNotification = sessionStorage.getItem('hasSeenLoginNotification');
    if (!hasSeenNotification) {
      setShowLoginNotification(true);
      sessionStorage.setItem('hasSeenLoginNotification', 'true');
    }

    return () => unsubscribe();
  }, [user]);

  if (loading) {
    return <div className="flex justify-center items-center h-screen"><p>Carregando...</p></div>;
  }
  
  if (isMobile) {
    return <MobileDashboard user={appUser} onLogout={onLogout} />;
  }

  return (
    <>
      <DesktopDashboard />
      {showLoginNotification && <NotificationDialog openOnMount={true} />}
    </>
  );
}
