
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Download, PlusCircle, Trash2, MoreVertical, Edit, User, Calendar, UserCog, CalendarClock, File as FileIcon, Search, ClipboardList } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { format } from 'date-fns';
import { collection, getDocs, deleteDoc, doc, query, orderBy, where } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import Link from 'next/link';
import { onAuthStateChanged } from 'firebase/auth';
import { Badge } from '@/components/ui/badge';

type InspectionArea = 'Segurança' | 'Meio Ambiente' | 'Programa 5S';

interface InspectionItem {
  id: number;
  text: string;
}

interface InspectionForm {
  id: string; // Firestore document ID
  plantId: string;
  name: string;
  items: InspectionItem[];
  inspectionArea: InspectionArea;
  createdBy: string;
  createdAt: string;
  lastModifiedBy: string;
  lastModifiedAt: string;
}

export default function InspectionFormsPage() {
  const [forms, setForms] = useState<InspectionForm[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [userProfile, setUserProfile] = useState<string | null>(null);
  
  const [deletingForm, setDeletingForm] = useState<InspectionForm | null>(null);

  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
        if (currentUser) {
            const q = query(collection(db, "users"), where("email", "==", currentUser.email));
            const querySnapshot = await getDocs(q);
            if (!querySnapshot.empty) {
                setUserProfile(querySnapshot.docs[0].data().profile);
            }
        }
    });

    const fetchForms = async () => {
        const plantId = localStorage.getItem('selectedPlantId');
        if (!plantId && userProfile !== 'Administrador') {
            setLoading(false);
            return;
        }
      try {
        let q;
        if(userProfile === 'Administrador') {
            q = query(collection(db, 'inspection-forms'), orderBy('createdAt', 'desc'));
        } else {
            q = query(collection(db, 'inspection-forms'), where('plantId', '==', plantId), orderBy('createdAt', 'desc'));
        }
        
        const querySnapshot = await getDocs(q);
        const fetchedForms: InspectionForm[] = [];
        querySnapshot.forEach((doc) => {
          fetchedForms.push({ id: doc.id, ...doc.data() } as InspectionForm);
        });
        setForms(fetchedForms);
      } catch (error) {
        console.error("Error fetching forms: ", error);
      } finally {
        setLoading(false);
      }
    };

    if(userProfile) {
        fetchForms();
    }
    return () => unsubscribe();
  }, [userProfile]);

  const filteredForms = useMemo(() => {
    return forms.filter(form => 
      form.name.toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [forms, searchTerm]);

  const formatSimpleDate = (dateString: string) => {
    return format(new Date(dateString), 'dd/MM/yyyy');
  };

  const openDeleteDialog = (form: InspectionForm) => {
    setDeletingForm(form);
    setIsDeleteDialogOpen(true);
  };

  const handleDeleteForm = async () => {
    if (deletingForm) {
      try {
        await deleteDoc(doc(db, 'inspection-forms', deletingForm.id));
        setForms(forms.filter(form => form.id !== deletingForm.id));
      } catch (error) {
        console.error("Error deleting form: ", error);
      } finally {
        setIsDeleteDialogOpen(false);
        setDeletingForm(null);
      }
    }
  };

  const handleDownloadExcel = (form: InspectionForm) => {
    const worksheet = XLSX.utils.json_to_sheet(form.items.map(item => ({ 'Item de Inspeção': item.text })));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, form.name.substring(0, 31));
    XLSX.writeFile(workbook, `${form.name}.xlsx`);
  };

  const handleGeneratePdf = (form: InspectionForm) => {
    const doc = new jsPDF() as any;

    // Header
    doc.setFontSize(18);
    doc.text("MARRUA ENGENHARIA", 105, 20, { align: 'center' });
    doc.setFontSize(14);
    doc.text(form.name, 105, 30, { align: 'center' });

    // Table
    doc.autoTable({
      startY: 40,
      head: [['Item de Inspeção', 'C', 'NC', 'NA']],
      body: form.items.map(item => [item.text, '', '', '']),
      headStyles: {
        fillColor: [41, 128, 185], // Blue
        textColor: 255,
      },
      columnStyles: {
        0: { cellWidth: 140 },
        1: { cellWidth: 10, halign: 'center' },
        2: { cellWidth: 10, halign: 'center' },
        3: { cellWidth: 10, halign: 'center' },
      },
      didDrawCell: (data: any) => {
          if (data.section === 'body' && [1, 2, 3].includes(data.column.index)) {
              doc.rect(data.cell.x + 3, data.cell.y + 2, 4, 4);
          }
      }
    });

    // Footer with metadata
    const finalY = doc.autoTable.previous.finalY;
    doc.setFontSize(8);
    doc.setTextColor(150);
    const footerText = `Criado por: ${form.createdBy} em ${formatSimpleDate(form.createdAt)} | Modificado por: ${form.lastModifiedBy} em ${formatSimpleDate(form.lastModifiedAt)}`;
    doc.text(footerText, 14, finalY + 10);


    doc.save(`${form.name}.pdf`);
  };


  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between">
         <div>
            <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Formulários de Inspeção</h1>
            <p className="mt-1 text-md text-gray-600 dark:text-gray-400">Crie e gerencie modelos de inspeção.</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Buscar formulário..."
              className="pl-8 sm:w-[300px]"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <Button asChild>
            <Link href="/dashboard/inspection-forms/form">
              <PlusCircle className="mr-2 h-4 w-4" />
              Criar Formulário
            </Link>
          </Button>
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Formulários Cadastrados</CardTitle>
                <ClipboardList className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
                <div className="text-2xl font-bold">{forms.length}</div>
                <p className="text-xs text-muted-foreground">Total de modelos de inspeção</p>
            </CardContent>
        </Card>
      </div>

      {loading ? (
        <p>Carregando formulários...</p>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredForms.map((form) => (
            <Card key={form.id} className="flex flex-col">
              <CardHeader>
                  <div className="flex justify-between items-start">
                      <div>
                          <CardTitle>{form.name}</CardTitle>
                          <CardDescription>
                            <Badge variant="secondary">{form.inspectionArea}</Badge> - {form.items.length} itens
                          </CardDescription>
                      </div>
                      <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon">
                                  <MoreVertical className="h-4 w-4" />
                              </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                              <DropdownMenuItem asChild>
                                  <Link href={`/dashboard/inspection-forms/form?id=${form.id}`}>
                                    <Edit className="mr-2 h-4 w-4" />
                                    Editar
                                  </Link>
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => openDeleteDialog(form)} className="text-destructive">
                                  <Trash2 className="mr-2 h-4 w-4" />
                                  Excluir
                              </DropdownMenuItem>
                          </DropdownMenuContent>
                      </DropdownMenu>
                  </div>
              </CardHeader>
              <CardContent className="flex-grow space-y-4">
                <ul className="space-y-2 text-sm text-muted-foreground list-disc pl-5">
                  {form.items.slice(0, 4).map((item) => (
                    <li key={item.id}>{item.text}</li>
                  ))}
                  {form.items.length > 4 && <li>...e mais {form.items.length - 4}</li>}
                </ul>
                 <div className="text-xs text-muted-foreground space-y-2 border-t pt-4">
                    <div className="flex items-center gap-2">
                      <User className="h-3 w-3" />
                      <span>Criado por: {form.createdBy}</span>
                    </div>
                     <div className="flex items-center gap-2">
                      <Calendar className="h-3 w-3" />
                      <span>Criado em: {formatSimpleDate(form.createdAt)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <UserCog className="h-3 w-3" />
                      <span>Modificado por: {form.lastModifiedBy}</span>
                    </div>
                     <div className="flex items-center gap-2">
                      <CalendarClock className="h-3 w-3" />
                      <span>Modificado em: {formatSimpleDate(form.lastModifiedAt)}</span>
                    </div>
                </div>
              </CardContent>
              <CardFooter className="flex flex-col gap-2 items-stretch">
                <Button variant="outline" className="w-full" onClick={() => handleDownloadExcel(form)}>
                  <Download className="mr-2 h-4 w-4" />
                  Baixar Excel
                </Button>
                <Button variant="outline" className="w-full" onClick={() => handleGeneratePdf(form)}>
                  <FileIcon className="mr-2 h-4 w-4" />
                  Gerar PDF
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Você tem certeza?</AlertDialogTitle>
                    <AlertDialogDescription>
                        Essa ação não pode ser desfeita. Isso excluirá permanentemente o formulário "{deletingForm?.name}".
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDeleteForm}>Excluir</AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
