

'use client';

import React, { useState, useEffect } from 'react';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Download, FileText } from 'lucide-react';
import { format } from 'date-fns';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

interface jsPDFWithAutoTable extends jsPDF {
  autoTable: (options: any) => jsPDFWithAutoTable;
}

interface Attachment {
  name: string;
  url: string;
  path: string;
}

interface Employee {
    id: string;
    func: string;
}

interface RegisteredAttendee {
    id: string;
    name: string;
}

interface ManualAttendee {
    id: string;
    name: string;
    company: string;
    role: string;
}

interface DdsRecord {
  id: string;
  date: string;
  theme: string;
  objective: string;
  workShift: 'Adm' | 'Turno';
  attendees: (RegisteredAttendee | ManualAttendee)[];
  photos: Attachment[];
  createdBy: string;
}

export default function DdsDetailPage() {
  const router = useRouter();
  const params = useParams();
  const { toast } = useToast();
  const recordId = params.id as string;

  const [record, setRecord] = useState<DdsRecord | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  const formatUTCDate = (dateString: string | undefined) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    const utcDate = new Date(date.getTime() + userTimezoneOffset);
    return format(utcDate, 'dd/MM/yyyy');
  };

  useEffect(() => {
    const fetchRecord = async () => {
      if (!recordId) return;
      setLoading(true);
      try {
        const docRef = doc(db, 'dds', recordId);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          const fetchedRecord = { id: docSnap.id, ...docSnap.data() } as DdsRecord;
          setRecord(fetchedRecord);
          
          const employeeIds = fetchedRecord.attendees
            .filter(a => 'id' in a && !a.id.startsWith('manual-'))
            .map(a => a.id);
          
          if (employeeIds.length > 0) {
            const employeesQuery = query(collection(db, 'employees'), where('__name__', 'in', employeeIds));
            const employeesSnapshot = await getDocs(employeesQuery);
            const fetchedEmployees: Employee[] = [];
            employeesSnapshot.forEach(doc => {
              fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
            });
            setEmployees(fetchedEmployees);
          }
          
        } else {
          toast({
            variant: 'destructive',
            title: 'Erro',
            description: 'Registro de DDS não encontrado.',
          });
          router.push('/dashboard/dds');
        }
      } catch (error) {
        console.error('Error fetching DDS record:', error);
        toast({
          variant: 'destructive',
          title: 'Erro',
          description: 'Não foi possível carregar os dados do registro.',
        });
      } finally {
        setLoading(false);
      }
    };

    fetchRecord();
  }, [recordId, router, toast]);

  const handleGeneratePdf = async () => {
    if (!record) return;

    const doc = new jsPDF() as jsPDFWithAutoTable;
    let y = 20;

    // Header
    doc.setFontSize(16);
    doc.text('MARRUÁ ENGENHARIA', doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 8;
    doc.setFontSize(12);
    doc.text('Diálogo Diário de Segurança (DDS)', doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 12;

    // Details
    doc.autoTable({
        startY: y,
        body: [
            ['Tema:', record.theme],
            ['Objetivo:', record.objective],
            ['Data:', formatUTCDate(record.date)],
            ['Realizado por:', record.createdBy],
        ],
        theme: 'plain',
        styles: { fontSize: 9 },
        columnStyles: {
            0: { cellWidth: 25, fontStyle: 'bold' },
        }
    });
    y = doc.autoTable.previous.finalY + 8;
    
    // Registered Attendees
    const registeredAttendees = record.attendees.filter(a => 'id' in a && !a.id.startsWith('manual-')) as RegisteredAttendee[];
    const manualAttendees = record.attendees.filter(a => 'company' in a) as ManualAttendee[];

    if (registeredAttendees.length > 0) {
        const bodyData = [];
        const chunkSize = 3;
        for (let i = 0; i < registeredAttendees.length; i += chunkSize) {
            bodyData.push(registeredAttendees.slice(i, i + chunkSize).map(p => p.name));
        }
    
        doc.autoTable({
            startY: y,
            head: [[{ content: 'Participantes (Funcionários)', styles: { halign: 'left' }}]],
            body: bodyData,
            theme: 'plain',
            styles: { cellPadding: 1, fontSize: 9 },
            headStyles: { fillColor: [22, 160, 133], textColor: [255, 255, 255], fontSize: 10 },
        });
        y = doc.autoTable.previous.finalY + 8;
    }
    
    // Manual Attendees
    if (manualAttendees.length > 0) {
        const bodyData = manualAttendees.map(p => [p.name, p.company, p.role]);

        doc.autoTable({
            startY: y,
            head: [['Participante não Cadastrado', 'Empresa/Instituição', 'Cargo']],
            body: bodyData,
            styles: { fontSize: 9 },
            headStyles: { fillColor: [22, 160, 133], halign: 'left', fontSize: 10 },
        });
        y = doc.autoTable.previous.finalY + 8;
    }

    if (record.photos && record.photos.length > 0) {
      if (y > 200) {
        doc.addPage();
        y = 20;
      }
      
      doc.autoTable({
          startY: y,
          head: [[{content: 'Galeria de Fotos', styles: {halign: 'left'}}]],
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

      for (let i = 0; i < record.photos.length; i++) {
        const photo = record.photos[i];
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

    doc.save(`DDS_${formatUTCDate(record.date)}_${record.theme}.pdf`);
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-full">
        <p>Carregando...</p>
      </div>
    );
  }

  if (!record) {
    return null;
  }
  
  const registeredAttendees = record.attendees.filter(a => 'id' in a && !a.id.startsWith('manual-')) as RegisteredAttendee[];
  const manualAttendees = record.attendees.filter(a => 'company' in a) as ManualAttendee[];


  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-4">
            <Button variant="outline" size="icon" onClick={() => router.back()}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
                Detalhes do DDS
              </h1>
              <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                Informações completas do DDS de {formatUTCDate(record.date)}.
              </p>
            </div>
        </div>
        <Button onClick={handleGeneratePdf}>
            <FileText className="mr-2 h-4 w-4" />
            Gerar PDF
        </Button>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>{record.theme}</CardTitle>
          <CardDescription>
            Realizado em {formatUTCDate(record.date)} por {record.createdBy}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6 pt-6">
          <div>
            <Label className="font-semibold text-base">Objetivo</Label>
            <p className="text-sm text-muted-foreground mt-2">{record.objective}</p>
          </div>
           <div>
            <Label className="font-semibold text-base">Horário de trabalho</Label>
            <p className="text-sm text-muted-foreground mt-2">{record.workShift}</p>
          </div>
          <hr />
          <div>
            <Label className="font-semibold text-base">
              Lista de Presença
            </Label>
            <div className="flex flex-wrap gap-2 mt-2">
              {record.attendees.map((employee, index) => (
                <Badge key={index} variant="secondary">
                  {employee.name}
                </Badge>
              ))}
            </div>
          </div>

          <hr />

          <div>
            <Label className="font-semibold text-base">Galeria de Fotos</Label>
            {record.photos && record.photos.length > 0 ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 mt-2">
                {record.photos.map((photo, index) => (
                  <div key={index} className="relative group">
                    <Image
                      src={photo.url}
                      alt={photo.name}
                      width={300}
                      height={200}
                      className="rounded-md object-cover aspect-video"
                      data-ai-hint="safety meeting"
                    />
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <Button asChild variant="outline" size="sm">
                        <a
                          href={photo.url}
                          download={photo.name}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Download className="mr-2 h-3 w-3" />
                          Baixar
                        </a>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground mt-2">
                Nenhuma foto foi anexada a este registro.
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

