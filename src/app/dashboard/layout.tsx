
'use client'

import React, { useState, useEffect, createContext, useContext, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  UsersRound,
  ClipboardList,
  FileCheck,
  LogOut,
  Settings,
  ShieldAlert,
  Megaphone,
  Eye,
  BookUser,
  CalendarCheck,
  Boxes,
  User as UserIcon,
  FileText,
  Lightbulb,
  ThumbsUp,
  MessageSquareWarning,
  Presentation,
  Folder,
  BellIcon,
  Home,
  Menu,
} from 'lucide-react';

import {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarInset,
  SidebarFooter,
  SidebarSeparator,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  SidebarMenuSub,
  SidebarMenuSubButton,
} from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/logo';
import { auth, db } from '@/lib/firebase';
import { signOut, onAuthStateChanged } from 'firebase/auth';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { useIsMobile } from '@/hooks/use-mobile';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import NotificationDialog from '@/components/notification-dialog';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';


const navItems = [
  { href: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/dashboard/users', icon: Users, label: 'Controle de Acesso', adminOnly: true },
  { href: '/dashboard/employees', icon: UsersRound, label: 'Funcionários' },
  { 
    href: '/dashboard/inspections', 
    icon: FileCheck, 
    label: 'Inspeções',
    subItems: [
      { href: '/dashboard/inspection-forms', label: 'Formulários' },
      { href: '/dashboard/inspections/goals', label: 'Metas' },
    ]
  },
  { href: '/dashboard/action-plans', icon: ShieldAlert, label: 'Planos de Ação' },
  { href: '/dashboard/event-log', icon: Megaphone, label: 'Registro de Eventos' },
  { href: '/dashboard/behavioral-records', icon: Eye, label: 'Registro Comportamental' },
  { href: '/dashboard/dds', icon: MessageSquareWarning, label: 'Diálogo diário de segurança' },
  { href: '/dashboard/art-delivery', icon: FileText, label: 'Entrega de ART' },
  { href: '/dashboard/meetings', icon: Presentation, label: 'Registro de Reuniões' },
  { href: '/dashboard/proactivities', icon: ThumbsUp, label: 'Proativos' },
  { href: '/dashboard/training', icon: BookUser, label: 'Treinamentos' },
  { href: '/dashboard/ssma-planning', icon: CalendarCheck, label: 'Planejamento SSMA' },
  { href: '/dashboard/stock-control', icon: Boxes, label: 'Controle de Estoque' },
  { href: '/dashboard/document-revision', icon: FileText, label: 'Revisão de Documentos' },
  { 
    href: '/dashboard/documents', 
    icon: Folder, 
    label: 'Documentos',
    subItems: [
        { href: '/dashboard/documents/shared', label: 'Compartilhados' },
    ]
  },
  { href: '/dashboard/best-practices', icon: Lightbulb, label: 'Boas Práticas' },
];

const quickAccessItems = [
    { href: '/dashboard/inspections/form', icon: FileCheck, label: 'Registrar Inspeção' },
    { href: '/dashboard/inspections', icon: ClipboardList, label: 'Histórico de Inspeções' },
    { href: '/dashboard/action-plans', icon: ShieldAlert, label: 'Planos de Ação' },
    { href: '/dashboard/ssma-planning', icon: CalendarCheck, label: 'Planejamento SSMA' }
];

interface AppUser {
  name: string;
  email: string;
  profile: string;
  photoUrl?: string;
  plantId?: string;
}

interface NotificationContextType {
  notificationCount: number;
  setNotificationCount: (count: number) => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isMobile = useIsMobile();
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [notificationCount, setNotificationCount] = useState(0);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // State for scroll detection
  const [isFooterVisible, setIsFooterVisible] = useState(true);
  const lastScrollY = useRef(0);

  useEffect(() => {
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
      } else {
        router.push('/login');
      }
      setLoading(false);
    });

    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      if (currentScrollY > lastScrollY.current && currentScrollY > 50) {
        setIsFooterVisible(false); // Scrolling down
      } else {
        setIsFooterVisible(true); // Scrolling up
      }
      lastScrollY.current = currentScrollY;
    };

    if (isMobile) {
      window.addEventListener('scroll', handleScroll, { passive: true });
    }

    return () => {
      unsubscribe();
      if (isMobile) {
        window.removeEventListener('scroll', handleScroll);
      }
    };
  }, [router, isMobile]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      localStorage.removeItem('selectedPlantId');
      localStorage.removeItem('selectedPlantName');
      router.push('/login');
    } catch (error) {
      console.error("Erro ao fazer logout:", error);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p>Carregando...</p>
      </div>
    );
  }

  if (!appUser) {
    return null;
  }
  
  const visibleNavItems = navItems.filter(item => {
    if (item.href === '/dashboard/inspection-forms' || item.href === '/dashboard/inspections/goals') return false; 
    if (item.adminOnly) {
      return appUser.profile === 'Administrador';
    }
    return true;
  });

  const showMobileFooterNav = isMobile && pathname !== '/dashboard';

  if (isMobile) {
    return (
        <NotificationContext.Provider value={{ notificationCount, setNotificationCount }}>
            <div className="flex flex-col h-screen bg-background">
                <header className="sticky top-0 z-20 flex items-center justify-between p-4 border-b shrink-0 bg-background/80 backdrop-blur-sm">
                    <Sheet open={isMenuOpen} onOpenChange={setIsMenuOpen}>
                        <SheetTrigger asChild>
                            <Button variant="ghost" size="icon">
                                <Menu className="h-6 w-6" />
                            </Button>
                        </SheetTrigger>
                        <SheetContent side="left" className="w-[280px]">
                            <SheetHeader>
                                <SheetTitle className="text-xl">Menu de Acesso</SheetTitle>
                            </SheetHeader>
                            <div className="flex flex-col h-full py-4">
                                <nav className="flex flex-col gap-2 flex-grow">
                                    {quickAccessItems.map((item) => (
                                        <Link
                                            href={item.href}
                                            key={item.href}
                                            passHref
                                            onClick={() => setIsMenuOpen(false)}
                                            className="flex items-center gap-3 p-3 rounded-md hover:bg-muted"
                                        >
                                            <item.icon className="h-5 w-5 text-primary" />
                                            <span className="font-medium text-sm">{item.label}</span>
                                        </Link>
                                    ))}
                                </nav>
                                <Separator />
                                <Button variant="ghost" onClick={handleLogout} className="w-full justify-start mt-2">
                                    <LogOut className="mr-2 h-5 w-5" />
                                    Sair
                                </Button>
                            </div>
                        </SheetContent>
                    </Sheet>
                    <h1 className="text-lg font-bold tracking-tight text-gray-900 dark:text-gray-100">
                        SSMA MA50
                    </h1>
                     <div className="flex items-center gap-2">
                        <NotificationDialog 
                            triggerElement={
                                <Button variant="ghost" size="icon" className="relative">
                                    <BellIcon />
                                    {notificationCount > 0 && (
                                        <Badge className="absolute -top-1 -right-1 h-5 w-5 justify-center p-0">{notificationCount}</Badge>
                                    )}
                                </Button>
                            }
                        />
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Avatar className="h-8 w-8 cursor-pointer">
                                    <AvatarImage src={appUser.photoUrl} />
                                    <AvatarFallback>
                                        <UserIcon className="h-5 w-5" />
                                    </AvatarFallback>
                                </Avatar>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuLabel>Minha Conta</DropdownMenuLabel>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={handleLogout}>
                                    <LogOut className="mr-2 h-4 w-4" />
                                    <span>Sair</span>
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </header>
                <main className="flex-grow overflow-y-auto p-4 pb-20">
                  {React.cloneElement(children as React.ReactElement, { onLogout: handleLogout, user: appUser })}
                </main>
                {showMobileFooterNav && (
                    <div className={cn(
                        "fixed bottom-0 left-0 right-0 border-t bg-background/80 backdrop-blur-sm h-16 flex md:hidden items-center justify-center z-10 transition-transform duration-300",
                        isFooterVisible ? 'translate-y-0' : 'translate-y-full'
                    )}>
                        <Link href="/dashboard" passHref>
                            <Button variant="ghost" className="flex flex-col h-full items-center justify-center gap-1">
                                <Home className="h-6 w-6" />
                                <span className="text-xs">Início</span>
                            </Button>
                        </Link>
                    </div>
                )}
            </div>
        </NotificationContext.Provider>
    );
  }

  return (
    <NotificationContext.Provider value={{ notificationCount, setNotificationCount }}>
      <SidebarProvider>
        <Sidebar>
          <SidebarHeader>
            <div className="flex items-center gap-2 p-2">
              <Logo />
              <span className="font-semibold text-lg">SSMA MA50</span>
            </div>
          </SidebarHeader>
          <SidebarContent>
            <SidebarMenu>
              {visibleNavItems.map((item) => {
                const hasSubItems = item.subItems && item.subItems.length > 0;
                const isSubItemActive = hasSubItems && item.subItems.some(sub => pathname === sub.href);
                
                if (hasSubItems) {
                  return (
                    <Collapsible key={item.href} defaultOpen={pathname.startsWith(item.href)}>
                      <SidebarMenuItem>
                        <CollapsibleTrigger asChild>
                            <SidebarMenuButton
                              isSubmenu
                              isActive={pathname === item.href || isSubItemActive}
                              tooltip={{ children: item.label }}
                            >
                              <item.icon />
                              <span>{item.label}</span>
                            </SidebarMenuButton>
                        </CollapsibleTrigger>
                      </SidebarMenuItem>
                      <CollapsibleContent>
                        <SidebarMenuSub>
                            <SidebarMenuItem>
                              <SidebarMenuSubButton asChild isActive={pathname === item.href}>
                                <Link href={item.href}>Visão Geral</Link>
                              </SidebarMenuSubButton>
                            </SidebarMenuItem>
                            {item.subItems.map((subItem) => (
                              <SidebarMenuItem key={subItem.href}>
                                <SidebarMenuSubButton asChild isActive={pathname === subItem.href}>
                                    <Link href={subItem.href}>{subItem.label}</Link>
                                </SidebarMenuSubButton>
                              </SidebarMenuItem>
                            ))}
                        </SidebarMenuSub>
                      </CollapsibleContent>
                    </Collapsible>
                  );
                }

                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      asChild
                      isActive={pathname === item.href}
                      tooltip={{
                        children: item.label,
                      }}
                    >
                      <Link href={item.href}>
                        <item.icon />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarContent>
          <SidebarFooter>
            <SidebarSeparator />
            <div className="flex items-center gap-2 p-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0 group-data-[collapsible=icon]:py-2">
                <NotificationDialog 
                    triggerElement={
                        <Button variant="ghost" size="icon" className="relative">
                            <BellIcon />
                            {notificationCount > 0 && (
                                <Badge className="absolute -top-1 -right-1 h-5 w-5 justify-center p-0">{notificationCount}</Badge>
                            )}
                        </Button>
                    }
                />
                <Avatar className="h-8 w-8">
                  <AvatarImage src={appUser.photoUrl} />
                  <AvatarFallback>
                    <UserIcon />
                  </AvatarFallback>
                </Avatar>
                <div className="flex flex-col text-sm overflow-hidden group-data-[collapsible=icon]:hidden">
                  <span className="font-medium truncate">{appUser.name}</span>
                  <span className="text-muted-foreground truncate">{appUser.email}</span>
                </div>
            </div>
            <SidebarSeparator />
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip={{ children: 'Configurações' }}>
                  <Link href="/dashboard/settings">
                    <Settings />
                    <span>Configurações</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton onClick={handleLogout} asChild={false} tooltip={{ children: 'Sair' }}>
                    <LogOut />
                    <span>Sair</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset>
          <div className="p-8 pb-16 sm:pb-8">
            {React.cloneElement(children as React.ReactElement, { onLogout: handleLogout })}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </NotificationContext.Provider>
  );
}
