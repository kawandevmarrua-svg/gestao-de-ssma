
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { PlusCircle, MoreHorizontal, Edit, Trash2, Eye, ClipboardList, X, Calendar as CalendarIcon, Upload, FileText, CalendarPlus, History } from 'lucide-react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { collection, getDocs, deleteDoc, doc, query, where, orderBy, setDoc } from 'firebase/firestore';
import { db, auth, storage } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { format, parseISO, isValid, isWithinInterval } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ref, deleteObject, uploadString, getDownloadURL } from 'firebase/storage';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import type { DateRange } from 'react-day-picker';
import { cn, compressImage } from '@/lib/utils';
import Image from 'next/image';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

interface AttachmentState {
    name: string;
    url: string;
    path?: string;
}

interface ActionItem {
  id: number;
  what: string;
  who: string;
  when: string;
  status: 'Pendente' | 'Concluído' | 'Cancelada';
  evidenceUrl?: string;
  evidenceName?: string;
  evidencePath?: string;
  cancellationReason?: string;
  history?: { timestamp: string; user: string; action: string; details?: string; }[];
}

interface Participant {
  id: string;
  name: string;
  role: string;
  company?: string;
}

interface Development {
  id: number;
  participantName: string;
  text: string;
}

interface Meeting {
  id: string;
  plantId: string;
  date: string;
  startTime: string;
  agenda: string;
  participants: Participant[];
  developments: Development[];
  actions: ActionItem[];
  attachments?: AttachmentState[];
}

interface MeetingActionItem extends ActionItem {
  meetingId: string;
  meetingAgenda: string;
  meetingDate: string;
}

interface AppUser {
    name: string;
}

export default function MeetingsPage() {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [userProfile, setUserProfile] = useState<string | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [deletingMeeting, setDeletingMeeting] = useState<Meeting | null>(null);
  const { toast } = useToast();
  
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  const [actionsCurrentPage, setActionsCurrentPage] = useState(1);
  const ACTIONS_PER_PAGE = 5;

  const [actionFilters, setActionFilters] = useState({
    responsible: '',
    dateRange: undefined as DateRange | undefined,
  });

  const [isTreatActionDialogOpen, setIsTreatActionDialogOpen] = useState(false);
  const [treatingAction, setTreatingAction] = useState<MeetingActionItem | null>(null);
  const [evidenceAttachment, setEvidenceAttachment] = useState<AttachmentState | null>(null);

  const [isCancelActionDialogOpen, setIsCancelActionDialogOpen] = useState(false);
  const [cancelingAction, setCancelingAction] = useState<MeetingActionItem | null>(null);
  const [cancellationReason, setCancellationReason] = useState('');
  
  const [isPostponeDialogOpen, setIsPostponeDialogOpen] = useState(false);
  const [isHistoryDialogOpen, setIsHistoryDialogOpen] = useState(false);
  const [postponingAction, setPostponingAction] = useState<MeetingActionItem | null>(null);
  const [viewingActionHistory, setViewingActionHistory] = useState<MeetingActionItem | null>(null);
  const [newDeadline, setNewDeadline] = useState<Date | undefined>(undefined);
  const [postponeJustification, setPostponeJustification] = useState('');

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
        if (currentUser) {
            const userQuery = query(collection(db, "users"), where("email", "==", currentUser.email));
            const querySnapshot = await getDocs(userQuery);
            if (!querySnapshot.empty) {
                const userData = querySnapshot.docs[0].data();
                setUserProfile(userData.profile);
                setAppUser({ name: userData.name });
            }
        }
    });

    const fetchMeetings = async () => {
        const plantId = localStorage.getItem('selectedPlantId');
        if (!plantId && userProfile !== 'Administrador') {
            setLoading(false);
            return;
        }
        try {
            let q;
            if (userProfile === 'Administrador') {
                q = query(collection(db, 'meetings'), orderBy('date', 'desc'));
            } else {
                q = query(collection(db, 'meetings'), where('plantId', '==', plantId), orderBy('date', 'desc'));
            }
            
            const querySnapshot = await getDocs(q);
            const fetchedMeetings: Meeting[] = [];
            querySnapshot.forEach((doc) => {
                fetchedMeetings.push({ id: doc.id, ...doc.data() } as Meeting);
            });
            setMeetings(fetchedMeetings);
        } catch (error) {
            console.error("Error fetching meetings: ", error);
        } finally {
            setLoading(false);
        }
    };
    if (userProfile !== null) {
        fetchMeetings();
    }
    return () => unsubscribe();
  }, [userProfile]);
  
  const allActions = useMemo((): MeetingActionItem[] => {
    return meetings.flatMap(meeting =>
        (meeting.actions || []).map(action => ({
            ...action,
            meetingId: meeting.id,
            meetingAgenda: meeting.agenda,
            meetingDate: meeting.date,
        }))
    ).sort((a, b) => new Date(a.when).getTime() - new Date(b.when).getTime());
  }, [meetings]);

  const filteredActions = useMemo(() => {
    return allActions.filter(action => {
      if (action.status === 'Concluído' || action.status === 'Cancelada') return false;

      const responsibleMatch = action.who.toLowerCase().includes(actionFilters.responsible.toLowerCase());
      
      let dateMatch = true;
      if (actionFilters.dateRange?.from) {
        const actionDate = new Date(action.when + 'T00:00:00-03:00');
        if (isValid(actionDate)) {
          const toDate = actionFilters.dateRange.to ? new Date(actionFilters.dateRange.to.getTime() + 86400000 - 1) : actionFilters.dateRange.from;
          dateMatch = isWithinInterval(actionDate, { start: actionFilters.dateRange.from, end: toDate });
        } else {
          dateMatch = false;
        }
      }
      return responsibleMatch && dateMatch;
    });
  }, [allActions, actionFilters]);

  const paginatedActions = useMemo(() => {
    const startIndex = (actionsCurrentPage - 1) * ACTIONS_PER_PAGE;
    return filteredActions.slice(startIndex, startIndex + ACTIONS_PER_PAGE);
  }, [filteredActions, actionsCurrentPage]);

  const totalActionPages = Math.ceil(filteredActions.length / ACTIONS_PER_PAGE);

  const addActionHistoryEntry = (
    action: ActionItem,
    entry: { action: string; details?: string; },
    user: AppUser | null
  ) => {
    const newHistoryEntry = {
      timestamp: new Date().toISOString(),
      user: user?.name || 'Sistema',
      ...entry,
    };
    return [...(action.history || []), newHistoryEntry];
  };

  const openDeleteDialog = (meeting: Meeting) => {
    setDeletingMeeting(meeting);
    setIsDeleteAlertOpen(true);
  };
  
  const openTreatActionDialog = (action: MeetingActionItem) => {
      setTreatingAction(action);
      setEvidenceAttachment(action.evidenceUrl ? { name: action.evidenceName || 'Anexo', url: action.evidenceUrl, path: action.evidencePath } : null);
      setIsTreatActionDialogOpen(true);
  }

  const openCancelActionDialog = (action: MeetingActionItem) => {
    setCancelingAction(action);
    setCancellationReason('');
    setIsCancelActionDialogOpen(true);
  };

  const openPostponeDialog = (action: MeetingActionItem) => {
    setPostponingAction(action);
    setNewDeadline(action.when ? parseISO(action.when) : undefined);
    setPostponeJustification('');
    setIsPostponeDialogOpen(true);
  };

  const openHistoryDialog = (action: MeetingActionItem) => {
    setViewingActionHistory(action);
    setIsHistoryDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!deletingMeeting) return;
    try {
        if (deletingMeeting.attachments && deletingMeeting.attachments.length > 0) {
            for (const att of deletingMeeting.attachments) {
                if (att.path) await deleteObject(ref(storage, att.path));
            }
        }
        await deleteDoc(doc(db, 'meetings', deletingMeeting.id));
        setMeetings(meetings.filter(m => m.id !== deletingMeeting.id));
        toast({ title: 'Sucesso', description: 'Reunião excluída.' });
    } catch (error) {
        console.error("Error deleting meeting:", error);
        toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível excluir a reunião.' });
    } finally {
        setIsDeleteAlertOpen(false);
        setDeletingMeeting(null);
    }
  };

  const handleCancelAction = async () => {
    if (!cancelingAction) return;

    const originalMeeting = meetings.find(m => m.id === cancelingAction.meetingId);
    if (!originalMeeting) {
        toast({ variant: 'destructive', title: 'Erro', description: 'Reunião de origem não encontrada.' });
        return;
    }

    try {
        const updatedActions = originalMeeting.actions.map(action => {
            if (action.id === cancelingAction.id) {
                return {
                    ...action,
                    status: 'Cancelada' as 'Cancelada',
                    cancellationReason: cancellationReason,
                    history: addActionHistoryEntry(action, {
                        action: 'Ação Cancelada',
                        details: `Justificativa: ${cancellationReason}`,
                      }, appUser),
                };
            }
            return action;
        });

        const meetingDocRef = doc(db, 'meetings', originalMeeting.id);
        await setDoc(meetingDocRef, { actions: updatedActions }, { merge: true });

        setMeetings(meetings.map(m => m.id === originalMeeting.id ? { ...m, actions: updatedActions } : m));
        toast({ title: 'Sucesso', description: 'Ação cancelada com sucesso.' });
    } catch (error) {
        console.error("Error canceling action: ", error);
        toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível cancelar a ação.' });
    } finally {
        setIsCancelActionDialogOpen(false);
        setCancelingAction(null);
        setCancellationReason('');
    }
  };

  const handleTreatAction = async () => {
    if (!treatingAction) return;
    
    const originalMeeting = meetings.find(m => m.id === treatingAction.meetingId);
    if (!originalMeeting) {
        toast({ variant: 'destructive', title: 'Erro', description: 'Reunião de origem não encontrada.' });
        return;
    }

    try {
        let evidenceData = {
            url: treatingAction.evidenceUrl || null,
            name: treatingAction.evidenceName || null,
            path: treatingAction.evidencePath || null,
        };
        
        const isNewUpload = evidenceAttachment && evidenceAttachment.url.startsWith('data:');
        if (isNewUpload) {
            const filePath = `meeting-actions-evidence/${Date.now()}-${evidenceAttachment.name}`;
            const storageRef = ref(storage, filePath);
            await uploadString(storageRef, evidenceAttachment.url, 'data_url');
            const downloadURL = await getDownloadURL(storageRef);
            evidenceData = { url: downloadURL, name: evidenceAttachment.name, path: filePath };
        }

        const updatedActions = originalMeeting.actions.map(action => {
            if (action.id === treatingAction.id) {
                return {
                    ...action,
                    status: 'Concluído' as 'Concluído',
                    evidenceUrl: evidenceData.url,
                    evidenceName: evidenceData.name,
                    evidencePath: evidenceData.path,
                    history: addActionHistoryEntry(action, { action: 'Ação Concluída' }, appUser),
                };
            }
            return action;
        });

        const meetingDocRef = doc(db, 'meetings', originalMeeting.id);
        await setDoc(meetingDocRef, { actions: updatedActions }, { merge: true });

        setMeetings(meetings.map(m => m.id === originalMeeting.id ? { ...m, actions: updatedActions } : m));
        toast({ title: 'Sucesso', description: 'Ação atualizada com sucesso.' });
    } catch (error) {
        console.error("Error treating action: ", error);
        toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível atualizar a ação.' });
    } finally {
        setIsTreatActionDialogOpen(false);
        setTreatingAction(null);
        setEvidenceAttachment(null);
    }
  };
  
  const handlePostponeDeadline = async () => {
    if (!postponingAction || !newDeadline) return;

    const originalMeeting = meetings.find(m => m.id === postponingAction.meetingId);
    if (!originalMeeting) {
        toast({ variant: 'destructive', title: 'Erro', description: 'Reunião de origem não encontrada.' });
        return;
    }

    try {
        const updatedActions = originalMeeting.actions.map(action => {
            if (action.id === postponingAction.id) {
                return {
                    ...action,
                    when: format(newDeadline, 'yyyy-MM-dd'),
                    history: addActionHistoryEntry(action, {
                        action: 'Prazo Prorrogado',
                        details: `Novo prazo: ${format(newDeadline, 'dd/MM/yyyy')}. Justificativa: ${postponeJustification}`,
                    }, appUser),
                };
            }
            return action;
        });

        const meetingDocRef = doc(db, 'meetings', originalMeeting.id);
        await setDoc(meetingDocRef, { actions: updatedActions }, { merge: true });

        setMeetings(meetings.map(m => m.id === originalMeeting.id ? { ...m, actions: updatedActions } : m));
        toast({ title: 'Sucesso', description: 'Prazo da ação atualizado.' });
    } catch (error) {
        console.error("Error postponing deadline: ", error);
        toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível prorrogar o prazo.' });
    } finally {
        setIsPostponeDialogOpen(false);
        setPostponingAction(null);
    }
  };

  const paginatedMeetings = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return meetings.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [meetings, currentPage]);

  const totalPages = Math.ceil(meetings.length / ITEMS_PER_PAGE);
  
  const formatMeetingDate = (isoString: string) => {
    const date = parseISO(isoString);
    if (!isValid(date)) return 'Data inválida';
    return format(date, "dd 'de' MMMM 'de' yyyy", { locale: ptBR });
  };
  
  const formatActionDate = (dateString: string) => {
    if (!dateString) return 'N/A';
    const date = parseISO(dateString);
    if (!isValid(date)) return 'Data inválida';
    return format(date, 'dd/MM/yyyy');
  };
  
  const handleActionFilterChange = (filterName: keyof typeof actionFilters, value: any) => {
    setActionFilters(prev => ({ ...prev, [filterName]: value }));
    setActionsCurrentPage(1);
  };

  const clearActionFilters = () => {
    setActionFilters({ responsible: '', dateRange: undefined });
    setActionsCurrentPage(1);
  };
  
  const handleGeneratePdf = async (meeting: Meeting) => {
    const doc: any = new jsPDF();
    let y = 20;

    // Header
    doc.setFontSize(16);
    doc.text('MARRUA ENGENHARIA', doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 8;
    doc.setFontSize(12);
    doc.text('Ata de Reunião', doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 12;

    // Details
    doc.autoTable({
        startY: y,
        body: [
            ['Pauta:', meeting.agenda],
            ['Data:', formatMeetingDate(meeting.date)],
            ['Início:', meeting.startTime],
        ],
        theme: 'plain',
        styles: { fontSize: 9 },
        columnStyles: {
            0: { cellWidth: 25, fontStyle: 'bold' },
        }
    });
    y = doc.autoTable.previous.finalY + 8;

    // Participants
    const participantsData = meeting.participants.map(p => [p.name, p.role, p.company || 'N/A']);
    if (participantsData.length > 0) {
        doc.autoTable({
            startY: y,
            head: [['Participante', 'Função', 'Empresa']],
            body: participantsData,
            theme: 'striped',
            headStyles: { fillColor: [22, 160, 133], textColor: [255, 255, 255], fontSize: 10 },
            styles: { fontSize: 9 },
        });
        y = doc.autoTable.previous.finalY + 8;
    }

    // Developments
    if (meeting.developments && meeting.developments.length > 0) {
        doc.autoTable({
            startY: y,
            head: [[{ content: 'Desenvolvimento', styles: { halign: 'left' }}]],
            body: meeting.developments.map(d => [`${d.participantName}:\n${d.text}`]),
            theme: 'plain',
            headStyles: { fillColor: [22, 160, 133], textColor: [255, 255, 255], fontSize: 10 },
            styles: { fontSize: 9, cellPadding: 2 },
        });
        y = doc.autoTable.previous.finalY + 8;
    }
    
    // Actions
    if (meeting.actions && meeting.actions.length > 0) {
        const actionsData = meeting.actions.map(a => [a.what, a.who, formatActionDate(a.when), a.status]);
        doc.autoTable({
            startY: y,
            head: [['O quê?', 'Quem?', 'Quando?', 'Status']],
            body: actionsData,
            theme: 'striped',
            headStyles: { fillColor: [22, 160, 133], textColor: [255, 255, 255], fontSize: 10 },
            styles: { fontSize: 9 },
        });
        y = doc.autoTable.previous.finalY + 8;
    }
    
    // Attachments
    const imageContainer = document.createElement('div');
    imageContainer.style.position = 'absolute';
    imageContainer.style.left = '-9999px';
    document.body.appendChild(imageContainer);

    const imagePromises = (meeting.attachments || []).map((photo, index) => {
        return new Promise<HTMLImageElement>((resolve, reject) => {
            const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(photo.url)}`;
            const img = document.createElement('img');
            img.crossOrigin = 'anonymous';
            img.src = proxyUrl;
            img.id = `meeting-photo-${index}`;
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error(`Failed to load image via proxy: ${photo.url}`));
            imageContainer.appendChild(img);
        });
    });

    try {
        await Promise.all(imagePromises);
    } catch (error) {
        console.error("Error loading images for PDF:", error);
        toast({
            variant: "destructive",
            title: "Erro ao carregar imagens",
            description: "Não foi possível carregar as imagens para o PDF. Verifique sua conexão e tente novamente.",
        });
        document.body.removeChild(imageContainer);
        return;
    }

    if (meeting.attachments && meeting.attachments.length > 0) {
        if (y > 200) { doc.addPage(); y = 20; }
        
        doc.autoTable({
            startY: y,
            head: [[{ content: 'Anexos (Galeria de Fotos)', styles: { halign: 'left' } }]],
            headStyles: { fillColor: [22, 160, 133], fontSize: 10 },
        });
        y = doc.autoTable.previous.finalY + 5;

        const pageMargin = 14;
        const pageWidth = doc.internal.pageSize.getWidth();
        const availableWidth = pageWidth - 2 * pageMargin;
        const gap = 4;
        const photosPerRow = 2;
        const imgWidth = (availableWidth - (photosPerRow - 1) * gap) / photosPerRow;
        let currentX = pageMargin;
        let maxHeightInRow = 0;

        for (let i = 0; i < meeting.attachments.length; i++) {
            const imgElement = document.getElementById(`meeting-photo-${i}`) as HTMLImageElement;
            if (imgElement && imgElement.complete && imgElement.naturalHeight !== 0) {
                const imgHeight = (imgElement.height * imgWidth) / imgElement.width;
                if (y + imgHeight > doc.internal.pageSize.getHeight() - pageMargin) {
                    doc.addPage();
                    y = pageMargin;
                    currentX = pageMargin;
                    maxHeightInRow = 0;
                }
                doc.addImage(imgElement, 'JPEG', currentX, y, imgWidth, imgHeight);
                currentX += imgWidth + gap;
                if (imgHeight > maxHeightInRow) maxHeightInRow = imgHeight;
                if ((i + 1) % photosPerRow === 0) {
                    y += maxHeightInRow + gap;
                    currentX = pageMargin;
                    maxHeightInRow = 0;
                }
            }
        }
    }

    document.body.removeChild(imageContainer);
    doc.save(`ata_reuniao_${format(parseISO(meeting.date), 'yyyy-MM-dd')}.pdf`);
  };

  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Registro de Reuniões</h1>
          <p className="mt-1 text-md text-gray-600 dark:text-gray-400">Gerencie as atas e os registros de suas reuniões.</p>
        </div>
        <Button asChild>
          <Link href="/dashboard/meetings/form">
            <PlusCircle className="mr-2 h-4 w-4" />
            Nova Reunião
          </Link>
        </Button>
      </header>

      <Card>
        <CardHeader>
            <CardTitle>Ações Abertas</CardTitle>
            <CardDescription>Lista de todas as ações pendentes definidas nas reuniões.</CardDescription>
        </CardHeader>
        <CardContent>
            <div className="mb-6 p-4 border rounded-lg bg-muted/50">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Input
                        placeholder="Filtrar por responsável..."
                        value={actionFilters.responsible}
                        onChange={(e) => handleActionFilterChange('responsible', e.target.value)}
                    />
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button
                                id="date"
                                variant={"outline"}
                                className={cn(
                                    "w-full justify-start text-left font-normal",
                                    !actionFilters.dateRange && "text-muted-foreground"
                                )}
                            >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {actionFilters.dateRange?.from ? (
                                    actionFilters.dateRange.to ? (
                                        <>
                                            {format(actionFilters.dateRange.from, "LLL dd, y")} -{" "}
                                            {format(actionFilters.dateRange.to, "LLL dd, y")}
                                        </>
                                    ) : (
                                        format(actionFilters.dateRange.from, "LLL dd, y")
                                    )
                                ) : (
                                    <span>Filtrar por prazo...</span>
                                )}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                                initialFocus
                                mode="range"
                                defaultMonth={actionFilters.dateRange?.from}
                                selected={actionFilters.dateRange}
                                onSelect={(date) => handleActionFilterChange('dateRange', date)}
                                numberOfMonths={2}
                            />
                        </PopoverContent>
                    </Popover>
                    <Button variant="ghost" onClick={clearActionFilters}>
                        <X className="mr-2 h-4 w-4" />
                        Limpar Filtros
                    </Button>
                </div>
            </div>
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead className="w-[40%]">Ação</TableHead>
                        <TableHead>Responsável</TableHead>
                        <TableHead>Prazo</TableHead>
                        <TableHead>Reunião de Origem</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {loading ? (
                        <TableRow><TableCell colSpan={5} className="text-center">Carregando ações...</TableCell></TableRow>
                    ) : paginatedActions.length > 0 ? (
                        paginatedActions.map(action => (
                            <TableRow key={`${action.meetingId}-${action.id}`}>
                                <TableCell className="max-w-xs truncate">{action.what}</TableCell>
                                <TableCell>{action.who}</TableCell>
                                <TableCell>{formatActionDate(action.when)}</TableCell>
                                <TableCell className="max-w-[200px]">
                                    <Button asChild variant="link" className="p-0 h-auto whitespace-normal text-left leading-tight">
                                        <Link href={`/dashboard/meetings/${action.meetingId}`}>
                                            {action.meetingAgenda} ({formatMeetingDate(action.meetingDate)})
                                        </Link>
                                    </Button>
                                </TableCell>
                                <TableCell className="text-right">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button variant="ghost" size="icon">
                                                <MoreHorizontal className="h-4 w-4" />
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent>
                                            <DropdownMenuItem onClick={() => openTreatActionDialog(action)}>
                                                Tratar
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onClick={() => openPostponeDialog(action)}>
                                                <CalendarPlus className="mr-2 h-4 w-4" />
                                                Prorrogar Prazo
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onClick={() => openHistoryDialog(action)}>
                                                <History className="mr-2 h-4 w-4" />
                                                Ver Histórico
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onClick={() => openCancelActionDialog(action)} className="text-destructive">
                                                Cancelar
                                            </DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </TableCell>
                            </TableRow>
                        ))
                    ) : (
                        <TableRow>
                            <TableCell colSpan={5} className="h-24 text-center">
                                Nenhuma ação em aberto encontrada.
                            </TableCell>
                        </TableRow>
                    )}
                </TableBody>
            </Table>
        </CardContent>
        {totalActionPages > 1 && (
            <CardFooter className="flex justify-end items-center gap-4">
                <span className="text-sm text-muted-foreground">Página {actionsCurrentPage} de {totalActionPages}</span>
                <Button variant="outline" onClick={() => setActionsCurrentPage(p => Math.max(p - 1, 1))} disabled={actionsCurrentPage === 1}>Anterior</Button>
                <Button variant="outline" onClick={() => setActionsCurrentPage(p => Math.min(p + 1, totalActionPages))} disabled={actionsCurrentPage === totalActionPages}>Próximo</Button>
            </CardFooter>
        )}
      </Card>
      
      <Card>
        <CardHeader>
            <CardTitle>Reuniões Registradas</CardTitle>
            <CardDescription>Lista de todas as reuniões salvas.</CardDescription>
        </CardHeader>
        <CardContent>
            {loading ? (
                <p>Carregando reuniões...</p>
            ) : paginatedMeetings.length > 0 ? (
                <div className="space-y-4">
                    {paginatedMeetings.map(meeting => (
                        <div key={meeting.id} className="border p-4 rounded-lg flex justify-between items-center">
                            <div>
                               <p className="font-semibold">{meeting.agenda}</p>
                               <div className="flex items-center gap-4 text-sm text-muted-foreground">
                                   <span>Data: {formatMeetingDate(meeting.date)}</span>
                                   {meeting.actions && meeting.actions.length > 0 && (
                                    <div className="flex items-center gap-1">
                                        <ClipboardList className="h-4 w-4" />
                                        <span>{meeting.actions.length} {meeting.actions.length > 1 ? 'ações' : 'ação'}</span>
                                    </div>
                                   )}
                               </div>
                            </div>
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon">
                                        <MoreHorizontal className="h-4 w-4" />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent>
                                    <DropdownMenuItem asChild>
                                        <Link href={`/dashboard/meetings/${meeting.id}`}><Eye className="mr-2 h-4 w-4" /> Ver Detalhes</Link>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem asChild>
                                        <Link href={`/dashboard/meetings/form?id=${meeting.id}`}><Edit className="mr-2 h-4 w-4" /> Editar</Link>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => handleGeneratePdf(meeting)}>
                                        <FileText className="mr-2 h-4 w-4" /> Gerar PDF
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => openDeleteDialog(meeting)} className="text-destructive"><Trash2 className="mr-2 h-4 w-4" />Excluir</DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="text-center py-12">
                    <p className="text-muted-foreground">Nenhuma reunião registrada ainda. Clique em "Nova Reunião" para começar.</p>
                </div>
            )}
        </CardContent>
         {totalPages > 1 && (
            <CardFooter className="flex justify-end items-center gap-4">
                <span className="text-sm text-muted-foreground">Página {currentPage} de {totalPages}</span>
                <Button variant="outline" onClick={() => setCurrentPage(p => Math.max(p - 1, 1))} disabled={currentPage === 1}>Anterior</Button>
                <Button variant="outline" onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))} disabled={currentPage === totalPages}>Próximo</Button>
            </CardFooter>
        )}
      </Card>
      
       <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
                <AlertDialogDescription>
                    Esta ação não pode ser desfeita. Você tem certeza que deseja excluir este registro de reunião?
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">
                    Excluir
                </AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={isCancelActionDialogOpen} onOpenChange={setIsCancelActionDialogOpen}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Cancelar Ação</AlertDialogTitle>
                <AlertDialogDescription>
                    Você tem certeza que deseja cancelar esta ação? Por favor, forneça uma justificativa.
                </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="py-4">
                <Label htmlFor="cancellation-reason">Justificativa</Label>
                <Textarea
                    id="cancellation-reason"
                    value={cancellationReason}
                    onChange={(e) => setCancellationReason(e.target.value)}
                    placeholder="Descreva o motivo do cancelamento..."
                />
            </div>
            <AlertDialogFooter>
                <AlertDialogCancel onClick={() => { setIsCancelActionDialogOpen(false); setCancellationReason(''); }}>Voltar</AlertDialogCancel>
                <AlertDialogAction onClick={handleCancelAction} disabled={!cancellationReason.trim()}>Confirmar Cancelamento</AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={isTreatActionDialogOpen} onOpenChange={setIsTreatActionDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tratar Ação da Reunião</DialogTitle>
            <DialogDescription>Marque a ação como concluída e anexe uma evidência, se necessário.</DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <p className="text-sm"><strong>Ação:</strong> {treatingAction?.what}</p>
            <p className="text-sm"><strong>Responsável:</strong> {treatingAction?.who}</p>
            <div className="space-y-2">
              <Label htmlFor="evidence">Anexo de Evidência</Label>
              <Input
                id="evidence"
                type="file"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const compressedUrl = await compressImage(file);
                    setEvidenceAttachment({ name: file.name, url: compressedUrl });
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={() => document.getElementById('evidence')?.click()}>
                <Upload className="mr-2 h-4 w-4" />
                {evidenceAttachment ? 'Alterar Anexo' : 'Carregar Anexo'}
              </Button>
              {evidenceAttachment && (
                <div className="flex items-center gap-2 text-sm">
                  <Image src={evidenceAttachment.url} alt="Preview" width={40} height={40} className="rounded-md object-cover" data-ai-hint="evidence attachment" />
                  <span>{evidenceAttachment.name}</span>
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setIsTreatActionDialogOpen(false)}>Cancelar</Button>
            <Button onClick={handleTreatAction}>Marcar como Concluído</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      <Dialog open={isPostponeDialogOpen} onOpenChange={setIsPostponeDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Prorrogar Prazo da Ação</DialogTitle>
            <DialogDescription>Selecione um novo prazo e forneça uma justificativa.</DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="space-y-2">
                <Label>Novo Prazo</Label>
                <Popover>
                    <PopoverTrigger asChild>
                        <Button variant={"outline"} className={cn("w-full justify-start text-left font-normal", !newDeadline && "text-muted-foreground")}>
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {newDeadline ? format(newDeadline, "PPP", { locale: ptBR }) : <span>Escolha uma data</span>}
                        </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0">
                        <Calendar mode="single" selected={newDeadline} onSelect={setNewDeadline} initialFocus locale={ptBR} />
                    </PopoverContent>
                </Popover>
            </div>
            <div className="space-y-2">
                <Label htmlFor="postpone-justification">Justificativa</Label>
                <Textarea
                    id="postpone-justification"
                    value={postponeJustification}
                    onChange={(e) => setPostponeJustification(e.target.value)}
                    placeholder="Descreva o motivo da prorrogação..."
                />
            </div>
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setIsPostponeDialogOpen(false)}>Cancelar</Button>
            <Button onClick={handlePostponeDeadline} disabled={!postponeJustification.trim()}>Salvar Novo Prazo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      <Dialog open={isHistoryDialogOpen} onOpenChange={setIsHistoryDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Histórico da Ação</DialogTitle>
            <DialogDescription>{viewingActionHistory?.what}</DialogDescription>
          </DialogHeader>
          <div className="py-4 max-h-96 overflow-y-auto">
            {(viewingActionHistory?.history && viewingActionHistory.history.length > 0) ? (
              <div className="space-y-4">
                {viewingActionHistory.history.slice().reverse().map((log, index) => (
                  <div key={index} className="flex gap-4 text-sm">
                      <div className="flex flex-col items-center">
                        <History className="h-5 w-5 text-primary" />
                        {index < viewingActionHistory.history!.length -1 && 
                            <div className="flex-1 w-px bg-border my-1"></div>
                        }
                      </div>
                      <div>
                        <p className="font-semibold">{log.action}</p>
                        <p className="text-xs text-muted-foreground">{log.user} em {format(parseISO(log.timestamp), "dd/MM/yyyy HH:mm", { locale: ptBR })}</p>
                        {log.details && <p className="mt-1 text-muted-foreground text-xs p-2 bg-muted/50 rounded-md">{log.details}</p>}
                      </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-center text-muted-foreground">Nenhum histórico para esta ação.</p>
            )}
          </div>
          <DialogFooter>
            <Button onClick={() => setIsHistoryDialogOpen(false)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
