
'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { useToast } from "@/hooks/use-toast";
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Download } from 'lucide-react';
import { format } from 'date-fns';

interface EmergencyContact {
  name: string;
  phone: string;
}

interface Employee {
  id: string;
  photo: string;
  name: string;
  cpf: string;
  registration: string;
  func: string;
  status: 'Ativo' | 'Inativo';
  contractual: 'Sim' | 'Não';
  hiringDate?: string;
  terminationDate?: string;
  mobilizationDate?: string;
  demobilizationDate?: string;
  address?: string;
  busRoute?: string;
  contacts?: EmergencyContact[];
}

export default function EmployeeDetailPage() {
    const router = useRouter();
    const params = useParams();
    const { toast } = useToast();
    const employeeId = params.id as string;

    const [employee, setEmployee] = useState<Employee | null>(null);
    const [loading, setLoading] = useState(true);

    const formatUTCDate = (dateString: string | undefined) => {
        if (!dateString) return '-';
        const date = new Date(dateString);
        const userTimezoneOffset = date.getTimezoneOffset() * 60000;
        const utcDate = new Date(date.getTime() + userTimezoneOffset);
        return format(utcDate, 'dd/MM/yyyy');
    };

    useEffect(() => {
        const fetchEmployee = async () => {
            if (!employeeId) return;
            setLoading(true);
            try {
                const docRef = doc(db, 'employees', employeeId);
                const docSnap = await getDoc(docRef);

                if (docSnap.exists()) {
                    setEmployee({ id: docSnap.id, ...docSnap.data() } as Employee);
                } else {
                    toast({ variant: 'destructive', title: 'Erro', description: 'Funcionário não encontrado.' });
                    router.push('/dashboard/employees');
                }
            } catch (error) {
                console.error("Error fetching employee:", error);
                toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar os dados do funcionário.' });
            } finally {
                setLoading(false);
            }
        };

        fetchEmployee();
    }, [employeeId, router, toast]);

    if (loading) {
        return <div className="flex justify-center items-center h-full"><p>Carregando...</p></div>;
    }

    if (!employee) {
        return null;
    }

    return (
        <div className="flex flex-col gap-8">
            <header className="flex items-center gap-4">
                <Button variant="outline" size="icon" onClick={() => router.back()}>
                    <ArrowLeft className="h-4 w-4" />
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Detalhes do Funcionário</h1>
                    <p className="mt-1 text-md text-gray-600 dark:text-gray-400">
                        Informações completas do funcionário selecionado.
                    </p>
                </div>
            </header>
            
            <Card>
                <CardHeader>
                    <div className="flex items-start gap-6">
                        <div className="w-32 h-32 relative rounded-full overflow-hidden border-2 border-primary">
                            <Image src={employee.photo} alt={`Foto de ${employee.name}`} layout="fill" objectFit="cover" data-ai-hint="person" />
                        </div>
                        <div className="flex-1 space-y-1">
                            <CardTitle className="text-2xl">{employee.name}</CardTitle>
                            <CardDescription>{employee.func}</CardDescription>
                            <div className="flex items-center gap-2 pt-2">
                                <Badge variant={employee.status === 'Ativo' ? 'default' : 'destructive'} className={employee.status === 'Ativo' ? 'bg-green-500' : ''}>
                                    {employee.status}
                                </Badge>
                                 <Badge variant="secondary">
                                    Contratual: {employee.contractual || 'Não especificado'}
                                </Badge>
                            </div>
                        </div>
                         <Button asChild variant="outline" size="sm">
                            <a href={employee.photo} download={`foto_${employee.registration}.png`} target="_blank" rel="noopener noreferrer">
                                <Download className="mr-2 h-3 w-3" />
                                Baixar Foto
                            </a>
                        </Button>
                    </div>
                </CardHeader>
                <CardContent className="space-y-6 pt-6">
                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 text-sm">
                        <div className="space-y-1">
                            <Label className="font-semibold">CPF</Label>
                            <p>{employee.cpf}</p>
                        </div>
                        <div className="space-y-1">
                            <Label className="font-semibold">Matrícula</Label>
                            <p>{employee.registration}</p>
                        </div>
                        <div className="space-y-1">
                            <Label className="font-semibold">Endereço</Label>
                            <p>{employee.address || 'N/A'}</p>
                        </div>
                        <div className="space-y-1">
                            <Label className="font-semibold">Rota (ônibus)</Label>
                            <p>{employee.busRoute || 'N/A'}</p>
                        </div>
                    </div>
                    <hr />
                    <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 text-sm">
                         <div className="space-y-1">
                            <Label className="font-semibold">Contratação</Label>
                            <p>{formatUTCDate(employee.hiringDate)}</p>
                        </div>
                        <div className="space-y-1">
                            <Label className="font-semibold">Demissão</Label>
                            <p>{formatUTCDate(employee.terminationDate)}</p>
                        </div>
                        <div className="space-y-1">
                            <Label className="font-semibold">Mobilização</Label>
                            <p>{formatUTCDate(employee.mobilizationDate)}</p>
                        </div>
                        <div className="space-y-1">
                            <Label className="font-semibold">Desmobilização</Label>
                            <p>{formatUTCDate(employee.demobilizationDate)}</p>
                        </div>
                    </div>
                    <hr />
                     <div>
                        <Label className="font-semibold text-base">Contatos de Emergência</Label>
                        {employee.contacts && employee.contacts.length > 0 ? (
                            <ul className="list-disc pl-5 mt-2 space-y-1 text-sm">
                                {employee.contacts.map((contact, index) => (
                                    <li key={index}>{contact.name}: {contact.phone}</li>
                                ))}
                            </ul>
                        ) : <p className="text-sm text-muted-foreground mt-2">Nenhum contato de emergência cadastrado.</p>}
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
