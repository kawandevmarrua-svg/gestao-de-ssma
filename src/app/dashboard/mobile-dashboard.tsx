
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  FileCheck,
  ClipboardList,
  ShieldAlert,
  CalendarDays,
  Bell,
  LineChart,
} from 'lucide-react';
import { useNotifications } from './layout';
import { collection, getDocs, query, where, onSnapshot } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { format, parseISO, isSameMonth, getYear, setMonth, getDaysInMonth, startOfMonth, endOfMonth, eachWeekOfInterval, getDay, eachDayOfInterval } from 'date-fns';
import { Progress } from '@/components/ui/progress';


interface AppUser {
  id: string;
  name: string;
  photoUrl?: string;
}

interface MobileDashboardProps {
  user: AppUser | null;
  onLogout: () => void;
}

type InspectionArea = 'Segurança' | 'Meio Ambiente' | 'Programa 5S';
type InspectionPeriod = 'Diário' | 'Semanal' | 'Quinzenal' | 'Mensal';

interface InspectionGoal {
    id: string;
    plantId: string;
    userId: string;
    userName: string;
    profile: string;
    year: number;
    type: InspectionArea;
    period: InspectionPeriod;
    quantity: number;
}
interface InspectionRecord {
    id: string;
    plantId: string;
    date: string;
    author: string;
    authorId: string;
    authorProfile: string;
    inspectionArea: InspectionArea;
}

const quickAccessItems = [
  {
    href: '/dashboard/inspections/form',
    icon: FileCheck,
    label: 'Registrar Inspeção',
  },
  {
    href: '/dashboard/inspections',
    icon: ClipboardList,
    label: 'Histórico de Inspeções',
  },
  {
    href: '/dashboard/action-plans',
    icon: ShieldAlert,
    label: 'Planos de Ação',
  },
  {
    href: '/dashboard/ssma-planning',
    icon: CalendarDays,
    label: 'Calendário de Prazos',
  },
];

export default function MobileDashboard({ user, onLogout }: MobileDashboardProps) {
  const { notificationCount } = useNotifications();
  const firstName = user?.name.split(' ')[0];

  const [inspectionHistory, setInspectionHistory] = useState<InspectionRecord[]>([]);
  const [inspectionGoals, setInspectionGoals] = useState<InspectionGoal[]>([]);
  const [currentMonth] = useState(new Date());

  useEffect(() => {
    if (!user) return;
    const plantId = localStorage.getItem('selectedPlantId');

    const goalsQuery = plantId 
      ? query(collection(db, 'inspection-goals'), where('plantId', '==', plantId))
      : query(collection(db, 'inspection-goals'));
      
    const historyQuery = plantId 
      ? query(collection(db, 'inspections'), where('plantId', '==', plantId))
      : query(collection(db, 'inspections'));

    const unsubscribeGoals = onSnapshot(goalsQuery, (snapshot) => {
        const goals: InspectionGoal[] = [];
        snapshot.forEach(doc => goals.push({ id: doc.id, ...doc.data()} as InspectionGoal));
        setInspectionGoals(goals);
    });
    
    const unsubscribeHistory = onSnapshot(historyQuery, (snapshot) => {
        const history: InspectionRecord[] = [];
        snapshot.forEach(doc => history.push({ id: doc.id, ...doc.data()} as InspectionRecord));
        setInspectionHistory(history);
    });

    return () => {
        unsubscribeGoals();
        unsubscribeHistory();
    }
  }, [user]);

  const userInspectionProgress = useMemo(() => {
    if (!user) return { planned: 0, actual: 0, percentage: 0 };
    
    const userGoals = inspectionGoals.filter(goal => goal.userId === user.id && goal.year === getYear(currentMonth));
    let totalPlanned = 0;

    userGoals.forEach(goal => {
      const dateForMonth = setMonth(new Date(goal.year, 0, 1), getMonth(currentMonth));
      if (goal.period === 'Mensal') {
        totalPlanned += goal.quantity;
      } else if (goal.period === 'Quinzenal') {
        totalPlanned += goal.quantity * 2;
      } else if (goal.period === 'Semanal') {
        const weeksInMonth = eachWeekOfInterval({ start: startOfMonth(dateForMonth), end: endOfMonth(dateForMonth) });
        let validWeeksCount = 0;
        weeksInMonth.forEach(weekStart => {
          const weekDays = eachDayOfInterval({ start: weekStart, end: new Date(weekStart.getTime() + 6 * 24 * 60 * 60 * 1000) });
          let businessDaysInWeek = 0;
          weekDays.forEach(day => {
            const dayOfWeek = getDay(day);
            if (getMonth(day) === getMonth(currentMonth) && dayOfWeek >= 1 && dayOfWeek <= 5) {
              businessDaysInWeek++;
            }
          });
          if (businessDaysInWeek > 2) {
            validWeeksCount++;
          }
        });
        totalPlanned += goal.quantity * validWeeksCount;
      } else if (goal.period === 'Diário') {
          const totalDays = getDaysInMonth(dateForMonth);
          let businessDays = 0;
          for (let day = 1; day <= totalDays; day++) {
              const currentDate = new Date(goal.year, getMonth(currentMonth), day);
              const dayOfWeek = getDay(currentDate);
              if (dayOfWeek >= 1 && dayOfWeek <= 5) {
                  businessDays++;
              }
          }
          totalPlanned += goal.quantity * businessDays;
      }
    });

    const actual = inspectionHistory.filter(insp => insp.authorId === user.id && isSameMonth(parseISO(insp.date), currentMonth)).length;
    const percentage = totalPlanned > 0 ? Math.round((actual / totalPlanned) * 100) : 0;
    
    return { planned: totalPlanned, actual, percentage };
  }, [user, inspectionGoals, inspectionHistory, currentMonth]);


  return (
    <div className="p-4">
      <div className="flex flex-col gap-6">
        <div>
          <h2 className="text-2xl font-semibold">Olá, {firstName}</h2>
          <div className="flex items-center gap-2 mt-1 text-muted-foreground">
            <Bell className="h-4 w-4" />
            <p className="text-sm">Você tem {notificationCount} notificações.</p>
          </div>
        </div>

        <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Minha Meta de Inspeção (Mês)</CardTitle>
                <LineChart className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
                <div className="text-2xl font-bold">{userInspectionProgress.actual}/{userInspectionProgress.planned}</div>
                <p className="text-xs text-muted-foreground">
                    {userInspectionProgress.percentage}% da meta alcançada
                </p>
                <Progress value={userInspectionProgress.percentage} className="mt-2 h-2" />
            </CardContent>
        </Card>

        <div>
          <div className="grid grid-cols-2 gap-4">
            {quickAccessItems.map((item) => (
              <Link href={item.href} key={item.href} passHref>
                <Card className="flex flex-col items-center justify-center p-4 text-center aspect-square hover:bg-muted/50 transition-colors">
                  <item.icon className="h-10 w-10 mb-3 text-primary" />
                  <CardTitle className="text-base font-medium leading-tight">{item.label}</CardTitle>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      </div>
      <footer className="text-center text-xs text-muted-foreground mt-8">
        <p>Desenvolvimento e Suporte: Ronaldo T Andrade</p>
        <p>ronaldotj.trindade@gmail.com</p>
      </footer>
    </div>
  );
}
