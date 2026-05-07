import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import imageCompression from 'browser-image-compression';
import { eachWeekOfInterval, endOfMonth, getDay, getDaysInMonth, getMonth, getYear, startOfMonth, eachDayOfInterval as dateFnsEachDayOfInterval, type eachDayOfInterval } from "date-fns";

type InspectionArea = 'Segurança' | 'Meio Ambiente' | 'Programa 5S';
type InspectionPeriod = 'Diário' | 'Semanal' | 'Quinzenal' | 'Mensal';

interface User {
  id: string;
  name: string;
  profile: string;
  plantId?: string;
}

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

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export async function compressImage(file: File): Promise<string> {
  // Check if the file is an image before attempting to compress
  if (!file.type.startsWith('image/')) {
    // For non-image files, just convert to data URI without compression
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(reader.result as string);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  const options = {
    maxSizeMB: 0.5,
    maxWidthOrHeight: 800,
    useWebWorker: true,
  };
  try {
    const compressedFile = await imageCompression(file, options);
    const dataUrl = await imageCompression.getDataUrlFromFile(compressedFile);
    return dataUrl;
  } catch (error) {
    console.error('Erro ao comprimir imagem:', error);
    // Fallback para conversão direta se a compressão falhar
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(reader.result as string);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
}

export const calculatePlannedForMonth = (
  goals: InspectionGoal[],
  users: User[],
  year: number,
  monthIndex: number,
  typeFilter: InspectionArea | 'all' = 'all',
  periodFilter: InspectionPeriod | 'all' = 'all'
) => {
  const usersToConsider = users.map(u => u.id);
  
  return goals.reduce((sum, goal) => {
    if (
      goal.year !== year ||
      !usersToConsider.includes(goal.userId) ||
      (typeFilter !== 'all' && goal.type !== typeFilter) ||
      (periodFilter !== 'all' && goal.period !== periodFilter)
    ) {
      return sum;
    }

    const dateForMonth = new Date(year, monthIndex, 1);
    
    switch (goal.period) {
        case 'Mensal':
            return sum + goal.quantity;
        case 'Quinzenal':
            return sum + goal.quantity * 2;
        case 'Semanal': {
            const weeksInMonth = eachWeekOfInterval({ start: startOfMonth(dateForMonth), end: endOfMonth(dateForMonth) });
            let validWeeksCount = 0;
            weeksInMonth.forEach(weekStart => {
                const weekDays = dateFnsEachDayOfInterval({ start: weekStart, end: new Date(weekStart.getTime() + 6 * 24 * 60 * 60 * 1000) });
                let businessDaysInWeek = 0;
                weekDays.forEach(day => {
                    const dayOfWeek = getDay(day);
                    if (day.getMonth() === monthIndex && dayOfWeek >= 1 && dayOfWeek <= 5) {
                        businessDaysInWeek++;
                    }
                });
                if (businessDaysInWeek > 2) {
                    validWeeksCount++;
                }
            });
            return sum + (goal.quantity * validWeeksCount);
        }
        case 'Diário': {
            const totalDays = getDaysInMonth(dateForMonth);
            let businessDays = 0;
            for (let day = 1; day <= totalDays; day++) {
                const currentDate = new Date(year, monthIndex, day);
                const dayOfWeek = getDay(currentDate);
                if (dayOfWeek >= 1 && dayOfWeek <= 5) {
                    businessDays++;
                }
            }
            return sum + (goal.quantity * businessDays);
        }
        default:
            return sum;
    }
  }, 0);
};
