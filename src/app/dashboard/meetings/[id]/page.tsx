
'use client';

import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Download } from 'lucide-react';
import { useRouter, useParams } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useToast } from '@/hooks/use-toast';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import Image from 'next/image';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

interface RegisteredParticipant {
  id: string; // employee id
  name: string;
  role: string;
}

interface ManualParticipant {
  id: string; // manual id
  name: string;
  role: string;
  company: string;
}

type Participant = RegisteredParticipant | ManualParticipant;

interface Development {
  id: number;
  participantName: string;
  text: string;
}

interface ActionItem {
  id: number;
  what: string;
  who: string;
  when: string;
  status: 'Pendente' | 'Concluído' | 'Cancelada';
  evidenceUrl?: string;
  evidenceName?: string;
  cancellationReason?: string;
  history?: { timestamp: string; user: string; action: string; details?: string; }[];
}

interface Attachment {
    name: string;
    url: string;
}

interface Meeting {
    id: string;
    date: string;
    startTime: string;
    agenda: string;
    participants: Participant[];
    developments: Development[];
    actions: ActionItem[];
    attachments: Attachment[];
}

export default function MeetingDetailPage() {
  const router = useRouter();
  const params = useParams();
  const meetingId = params.id as string;
  const { toast } = useToast();
  
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (meetingId) {
        const fetchMeeting = async () => {
            setLoading(true);
            const docRef = doc(db, 'meetings', meetingId);
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                setMeeting({ id: docSnap.id, ...docSnap.data() } as Meeting);
            } else {
                toast({ variant: 'destructive', title: 'Erro', description: 'Reunião não encontrada.' });
                router.push('/dashboard/meetings');
            }
            setLoading(false);
        };
        fetchMeeting();
    }
  }, [meetingId, router, toast]);
  
  const formatMeetingDate = (isoString: string) => {
    return format(parseISO(isoString), "dd 'de' MMMM 'de' yyyy", { locale: ptBR });
  };
  
  const formatActionDate = (dateString: string) => {
    if (!dateString) return 'N/A';
    // Adjust for timezone issues when creating date from string
    return format(new Date(dateString + 'T00:00:00-03:00'), 'dd/MM/yyyy');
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
    const participantsData = meeting.participants.map(p => [p.name, p.role, (p as ManualParticipant).company || 'N/A']);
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
            const photo = meeting.attachments[i];
            try {
                const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(photo.url)}`;
                const imgResponse = await fetch(proxyUrl);
                if (!imgResponse.ok) throw new Error('Failed to fetch image');
                const imgBlob = await imgResponse.blob();

                const reader = new FileReader();
                const imgData = await new Promise<string>((resolve, reject) => {
                    reader.onload = e => resolve(e.target?.result as string);
                    reader.onerror = e => reject(e);
                    reader.readAsDataURL(imgBlob);
                });

                const imgProps = doc.getImageProperties(imgData);
                const imgHeight = (imgProps.height * imgWidth) / imgProps.width;

                if (y + imgHeight > doc.internal.pageSize.getHeight() - pageMargin) {
                    doc.addPage();
                    y = pageMargin;
                    currentX = pageMargin;
                    maxHeightInRow = 0;
                }

                doc.addImage(imgData, 'JPEG', currentX, y, imgWidth, imgHeight);
                currentX += imgWidth + gap;

                if (imgHeight > maxHeightInRow) {
                    maxHeightInRow = imgHeight;
                }
                if ((i + 1) % photosPerRow === 0) {
                    y += maxHeightInRow + gap;
                    currentX = pageMargin;
                    maxHeightInRow = 0;
                }
            } catch (error) {
                console.error("Error adding image to PDF:", error);
                y += 5;
                doc.text(`Erro ao carregar imagem: ${photo.name}`, currentX, y);
                y += 5;
            }
        }
    }

    doc.save(`ata_reuniao_${format(parseISO(meeting.date), 'yyyy-MM-dd')}.pdf`);
  };

  if (loading) {
    return <div className="text-center py-12">Carregando detalhes da reunião...</div>;
  }

  if (!meeting) {
    return null;
  }

  const registeredParticipants = meeting.participants.filter(p => !('company' in p)) as RegisteredParticipant[];
  const manualParticipants = meeting.participants.filter(p => 'company' in p) as ManualParticipant[];

  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center gap-4">
        <Button variant="outline" size="icon" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Detalhes da Reunião</h1>
          <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
            Visualização dos detalhes da reunião registrada.
          </p>
        </div>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>{meeting.agenda}</CardTitle>
          <CardDescription>
            {formatMeetingDate(meeting.date)} às {meeting.startTime}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-8">
            <section>
                <h3 className="font-semibold text-lg mb-2">Participantes</h3>
                <div className="flex flex-wrap gap-2">
                    {meeting.participants.map(p => (
                        <Badge key={p.id} variant="secondary">
                            {p.name} ({'company' in p ? `${p.role}, ${p.company}` : p.role})
                        </Badge>
                    ))}
                </div>
            </section>
            
            <section>
                <h3 className="font-semibold text-lg mb-2">Desenvolvimento</h3>
                <div className="space-y-4">
                    {meeting.developments.map(d => (
                        <div key={d.id} className="p-3 border rounded-md bg-muted/50">
                            <p className="font-semibold text-sm">{d.participantName}:</p>
                            <p className="text-sm whitespace-pre-wrap">{d.text}</p>
                        </div>
                    ))}
                </div>
            </section>
            
            <section>
                <h3 className="font-semibold text-lg mb-2">Plano de Ação</h3>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>O quê?</TableHead>
                            <TableHead>Quem?</TableHead>
                            <TableHead>Quando?</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Evidência</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {meeting.actions.map(a => (
                            <TableRow key={a.id}>
                                <TableCell>{a.what}</TableCell>
                                <TableCell>{a.who}</TableCell>
                                <TableCell>{formatActionDate(a.when)}</TableCell>
                                <TableCell>
                                    <Badge variant={a.status === 'Concluído' ? 'default' : a.status === 'Cancelada' ? 'destructive' : 'secondary'} className={a.status === 'Concluído' ? 'bg-green-500' : ''}>
                                        {a.status}
                                    </Badge>
                                </TableCell>
                                 <TableCell>
                                    {a.evidenceUrl ? (
                                        <Button asChild variant="outline" size="sm">
                                            <a href={a.evidenceUrl} download={a.evidenceName} target="_blank" rel="noopener noreferrer">
                                                <Download className="mr-2 h-3 w-3" /> Baixar
                                            </a>
                                        </Button>
                                    ) : 'N/A'}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </section>

            {meeting.attachments && meeting.attachments.length > 0 && (
                <section>
                    <h3 className="font-semibold text-lg mb-2">Anexos</h3>
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                        {meeting.attachments.map((att, index) => (
                             <div key={index} className="relative group">
                                <Image
                                    src={att.url}
                                    alt={att.name}
                                    width={200}
                                    height={150}
                                    className="rounded-md object-cover aspect-video"
                                    data-ai-hint="meeting photo"
                                />
                                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                    <Button asChild variant="outline" size="sm">
                                        <a href={att.url} download={att.name} target="_blank" rel="noopener noreferrer">
                                            <Download className="mr-2 h-3 w-3" />
                                            Baixar
                                        </a>
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}
        </CardContent>
      </Card>
    </div>
  );
}
