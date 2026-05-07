

'use client';

import React, { useMemo, useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import {
  collection,
  getDocs,
  setDoc,
  doc,
  query,
  where,
  deleteDoc,
  orderBy,
} from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LabelList,
} from 'recharts';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Download, MoreHorizontal, PlusCircle, Users, X as XIcon, Eye, Trash2, UsersRound, ArrowUpDown, FilePlus, Edit } from 'lucide-react';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { format, isValid, parseISO } from 'date-fns';


interface EmergencyContact {
  name: string;
  phone: string;
}

interface Employee {
  id: string; // Firestore document ID
  photo: string;
  name: string;
  cpf: string;
  registration: string;
  func: string;
  status: 'Ativo' | 'Inativo';
  contractual: 'Sim' | 'Não';
  plantId?: string;
  managementName?: string;
  hiringDate?: string;
  terminationDate?: string;
  mobilizationDate?: string;
  demobilizationDate?: string;
  address?: string;
  busRoute?: string;
  contacts?: EmergencyContact[];
  history?: HistoryLog[];
}

interface HistoryLog {
  timestamp: string;
  user: string;
  action: string;
  details?: string;
}

interface EmployeeFunction {
  id: string;
  name: string;
}

interface ContractualPlanning {
  id: string;
  contractNumber: string;
  function: string;
  plannedQuantity: number;
}

interface Plant {
  id: string;
  name: string;
}

interface Management {
    id: string;
    name: string;
    plantId: string;
    plantName: string;
}

const formatXAxisTick = (tick: string) => {
  if (tick.length > 10) {
    return `${tick.substring(0, 10)}...`;
  }
  return tick;
};

export default function EmployeeRegistrationPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pageParam = searchParams.get('page');

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [plants, setPlants] = useState<Plant[]>([]);
  const [managements, setManagements] = useState<Management[]>([]);
  const [employeeFunctions, setEmployeeFunctions] = useState<EmployeeFunction[]>([]);
  const [contractualPlanning, setContractualPlanning] = useState<ContractualPlanning[]>([]);
  const [isConfirmAlertOpen, setIsConfirmAlertOpen] = useState(false);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [userProfile, setUserProfile] = useState<string | null>(null);
  
  const [togglingEmployee, setTogglingEmployee] = useState<Employee | null>(null);
  const [deletingEmployee, setDeletingEmployee] = useState<Employee | null>(null);

  const [filters, setFilters] = useState({
    name: '',
    registration: '',
    func: 'all',
    status: 'all',
    managementName: 'all',
  });

  const [chartStatusFilter, setChartStatusFilter] = useState<'Ativo' | 'Inativo' | 'all'>('Ativo');
  const [currentPage, setCurrentPage] = useState(pageParam ? parseInt(pageParam, 10) : 1);
  const ITEMS_PER_PAGE = 5;
  const [sortConfig, setSortConfig] = useState<{ key: keyof Employee | null; direction: 'ascending' | 'descending' }>({
    key: 'name',
    direction: 'ascending',
  });
  
  const addHistoryEntry = (employee: Employee, action: string, details?: string): HistoryLog[] => {
    const newEntry: HistoryLog = {
      timestamp: new Date().toISOString(),
      user: 'Usuário do Sistema', // Substituir pelo usuário real quando houver autenticação
      action,
    };

    if (details) {
      newEntry.details = details;
    }
    
    return [...(employee.history || []), newEntry];
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        try {
          const q = query(collection(db, "users"), where("email", "==", currentUser.email));
          const querySnapshot = await getDocs(q);
          if (!querySnapshot.empty) {
            setUserProfile(querySnapshot.docs[0].data().profile);
          } else {
            setUserProfile('Convidado');
          }
        } catch (error) {
          console.error("Erro ao buscar perfil do usuário:", error);
          setUserProfile(null);
        }
      } else {
        setUserProfile(null);
      }
    });

    const fetchInitialData = async () => {
      try {
        const plantId = localStorage.getItem('selectedPlantId');
        
        const [employeesSnapshot, functionsSnapshot, planningSnapshot, plantsSnapshot, managementsSnapshot] = await Promise.all([
          getDocs(collection(db, 'employees')),
          getDocs(query(collection(db, 'employee-functions'), orderBy('name'))),
          getDocs(collection(db, 'contractual-planning')),
          getDocs(collection(db, 'plants')),
          getDocs(query(collection(db, 'managements'), orderBy('name')))
        ]);
        
        let fetchedEmployees: Employee[] = [];
        employeesSnapshot.forEach((doc) => {
          fetchedEmployees.push({ id: doc.id, ...doc.data() } as Employee);
        });
        
        if(userProfile !== 'Administrador' && plantId) {
            setEmployees(fetchedEmployees.filter(e => e.plantId === plantId));
        } else {
            setEmployees(fetchedEmployees);
        }

        const fetchedPlants: Plant[] = [];
        plantsSnapshot.forEach((doc) => {
          fetchedPlants.push({ id: doc.id, ...doc.data() } as Plant);
        });
        setPlants(fetchedPlants);

        const fetchedManagements: Management[] = [];
        managementsSnapshot.forEach((doc) => {
          fetchedManagements.push({ id: doc.id, ...doc.data() } as Management);
        });
        setManagements(fetchedManagements);
        
        const fetchedFunctions: EmployeeFunction[] = [];
        functionsSnapshot.forEach((doc) => {
          fetchedFunctions.push({ id: doc.id, ...doc.data() } as EmployeeFunction);
        });
        setEmployeeFunctions(fetchedFunctions);

        const fetchedPlanning: ContractualPlanning[] = [];
        planningSnapshot.forEach((doc) => {
            fetchedPlanning.push({ id: doc.id, ...doc.data() } as ContractualPlanning);
        });
        setContractualPlanning(fetchedPlanning);

      } catch (error) {
        console.error("Error fetching data: ", error);
      } finally {
        setLoading(false);
      }
    };

    if (userProfile !== null) {
      fetchInitialData();
    }
    
    return () => unsubscribe();
  }, [userProfile]);

  useEffect(() => {
    const page = pageParam ? parseInt(pageParam, 10) : 1;
    setCurrentPage(page);
  }, [pageParam]);

  const updatePage = (newPage: number) => {
    setCurrentPage(newPage);
    router.push(`/dashboard/employees?page=${newPage}`, { scroll: false });
  };
  
  const employeesByManagement = useMemo(() => {
    return managements.map(management => {
        const count = employees.filter(
            employee => employee.managementName === management.name && employee.status === 'Ativo'
        ).length;
        return {
            ...management,
            employeeCount: count
        };
    }).filter(m => m.employeeCount > 0);
  }, [employees, managements]);


  const handleFilterChange = (filterName: keyof typeof filters, value: string) => {
    setFilters(prev => ({ ...prev, [filterName]: value }));
    setCurrentPage(1);
  };
  
  const clearFilters = () => {
    setFilters({ name: '', registration: '', func: 'all', status: 'all', managementName: 'all' });
    setCurrentPage(1);
  };
  
  const filteredEmployees = useMemo(() => {
    let sortableItems = [...employees];

    if (sortConfig.key) {
      sortableItems.sort((a, b) => {
        const valA = a[sortConfig.key!] || '';
        const valB = b[sortConfig.key!] || '';
        
        if (valA < valB) {
          return sortConfig.direction === 'ascending' ? -1 : 1;
        }
        if (valA > valB) {
          return sortConfig.direction === 'ascending' ? 1 : -1;
        }
        return 0;
      });
    }

    return sortableItems.filter(employee => {
        const nameMatch = filters.name === '' || employee.name.toLowerCase().includes(filters.name.toLowerCase());
        const registrationMatch = filters.registration === '' || employee.registration.toLowerCase().includes(filters.registration.toLowerCase());
        const funcMatch = filters.func === 'all' || employee.func === filters.func;
        const statusMatch = filters.status === 'all' || employee.status === filters.status;
        const managementMatch = filters.managementName === 'all' || employee.managementName === filters.managementName;
        return nameMatch && registrationMatch && funcMatch && statusMatch && managementMatch;
    });
  }, [employees, filters, sortConfig]);

  const requestSort = (key: keyof Employee) => {
    let direction: 'ascending' | 'descending' = 'ascending';
    if (sortConfig.key === key && sortConfig.direction === 'ascending') {
      direction = 'descending';
    }
    setSortConfig({ key, direction });
  };
  
  const paginatedEmployees = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return filteredEmployees.slice(startIndex, endIndex);
  }, [filteredEmployees, currentPage]);

  const totalPages = Math.ceil(filteredEmployees.length / ITEMS_PER_PAGE);

  const activeEmployeesCount = useMemo(() => {
    return employees.filter(emp => emp.status === 'Ativo').length;
  }, [employees]);

  const totalPlannedCount = useMemo(() => {
    return contractualPlanning.reduce((total, plan) => total + plan.plannedQuantity, 0);
  }, [contractualPlanning]);
  
  const employeesByFunctionChartData = useMemo(() => {
    const filtered = employees.filter(emp => {
      if (chartStatusFilter === 'all') return true;
      return emp.status === chartStatusFilter;
    });

    const counts = filtered.reduce((acc, emp) => {
      acc[emp.func] = (acc[emp.func] || 0) + 1;
      return acc;
    }, {} as { [key: string]: number });
      
    return Object.keys(counts).map(func => ({ func, count: counts[func] }));
  }, [employees, chartStatusFilter]);
  
  const openConfirmAlert = (employee: Employee) => {
    setTogglingEmployee(employee);
    setIsConfirmAlertOpen(true);
  };

  const openDeleteAlert = (employee: Employee) => {
    setDeletingEmployee(employee);
    setIsDeleteAlertOpen(true);
  };
  
  const handleToggleStatus = async () => {
    if (togglingEmployee) {
        const newStatus = togglingEmployee.status === 'Ativo' ? 'Inativo' : 'Ativo';
        try {
            const updatedEmployee: Employee = {
                ...togglingEmployee,
                status: newStatus,
                history: addHistoryEntry(togglingEmployee, `Status alterado para '${newStatus}'`)
            };
            const employeeDocRef = doc(db, 'employees', togglingEmployee.id);
            await setDoc(employeeDocRef, { status: newStatus, history: updatedEmployee.history }, { merge: true });
            setEmployees(employees.map(emp => 
                emp.id === togglingEmployee.id 
                ? updatedEmployee
                : emp
            ));
        } catch (error) {
            console.error("Error toggling status: ", error);
        } finally {
            setIsConfirmAlertOpen(false);
            setTogglingEmployee(null);
        }
    }
  };

  const handleDeleteEmployee = async () => {
    if (deletingEmployee) {
        try {
            await deleteDoc(doc(db, 'employees', deletingEmployee.id));
            setEmployees(employees.filter(emp => emp.id !== deletingEmployee.id));
        } catch (error) {
            console.error("Error deleting employee: ", error);
        } finally {
            setIsDeleteAlertOpen(false);
            setDeletingEmployee(null);
        }
    }
  };

  const formatUTCDate = (dateString: string | undefined) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    if (!isValid(date)) return '';
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    const utcDate = new Date(date.getTime() + userTimezoneOffset);
    return format(utcDate, 'dd/MM/yyyy');
  };

  const handleDownloadExcel = () => {
    const dataToExport = employees.map(emp => ({
      'Nome': emp.name,
      'Matrícula': emp.registration,
      'Função': emp.func,
      'CPF': emp.cpf,
      'Data de contratação': formatUTCDate(emp.hiringDate),
      'Data de demissão': formatUTCDate(emp.terminationDate),
      'Data de mobilização': formatUTCDate(emp.mobilizationDate),
      'Data de desmobilização': formatUTCDate(emp.demobilizationDate),
      'Rota de ônibus': emp.busRoute || '',
      'Endereço': emp.address || '',
      'Status': emp.status,
    }));

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Funcionários');
    XLSX.writeFile(workbook, 'funcionarios.xlsx');
  };


  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center justify-between">
        <div>
            <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Cadastro de Funcionários</h1>
            <p className="mt-1 text-md text-gray-600 dark:text-gray-400">Gerencie as informações e o status dos funcionários.</p>
        </div>
      </header>
      
      <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
        <Card className="cursor-pointer hover:bg-muted/50" onClick={() => handleFilterChange('status', 'Ativo')}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Funcionários Ativos</CardTitle>
            <UsersRound className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
             <div className="text-2xl font-bold">{activeEmployeesCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Efetivo Previsto</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalPlannedCount}</div>
          </CardContent>
          <CardFooter>
            <Button asChild variant="outline" size="sm" className="w-full">
                <Link href="/dashboard/employees/contractual-planning">
                    <FilePlus className="mr-2 h-4 w-4" />
                    Gerenciar Efetivo
                </Link>
            </Button>
          </CardFooter>
        </Card>
        {employeesByManagement.map(management => (
            <Card key={management.id} className="cursor-pointer hover:bg-muted/50" onClick={() => handleFilterChange('managementName', management.name)}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">{management.name}</CardTitle>
                    <Users className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                    <div className="text-2xl font-bold">{management.employeeCount}</div>
                    <p className="text-xs text-muted-foreground">
                        Funcionários ativos nesta gerência.
                    </p>
                </CardContent>
            </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
            <div>
                <CardTitle>Lista de Funcionários</CardTitle>
                <CardDescription>Uma lista de todos os funcionários cadastrados.</CardDescription>
            </div>
             <div className="flex items-center gap-2">
                <Button variant="outline" onClick={handleDownloadExcel}>
                    <Download className="mr-2 h-4 w-4" />
                    Baixar Excel
                </Button>
                <Button asChild>
                    <Link href="/dashboard/employees/form">
                    <PlusCircle className="mr-2 h-4 w-4" />
                    Adicionar Funcionário
                    </Link>
                </Button>
            </div>
        </CardHeader>
        <CardContent>
            <div className="mb-6 p-4 border rounded-lg bg-muted/50">
              <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
                  <Input 
                      placeholder="Filtrar por nome..." 
                      value={filters.name} 
                      onChange={(e) => handleFilterChange('name', e.target.value)}
                  />
                  <Input 
                      placeholder="Filtrar por matrícula..." 
                      value={filters.registration} 
                      onChange={(e) => handleFilterChange('registration', e.target.value)}
                  />
                  <Select value={filters.func} onValueChange={(v) => handleFilterChange('func', v)}>
                      <SelectTrigger><SelectValue placeholder="Filtrar por Função" /></SelectTrigger>
                      <SelectContent>
                          <SelectItem value="all">Todas as Funções</SelectItem>
                          {employeeFunctions.map(func => <SelectItem key={func.id} value={func.name}>{func.name}</SelectItem>)}
                      </SelectContent>
                  </Select>
                  <Select value={filters.status} onValueChange={(v) => handleFilterChange('status', v)}>
                      <SelectTrigger><SelectValue placeholder="Filtrar por Status" /></SelectTrigger>
                      <SelectContent>
                          <SelectItem value="all">Todos os Status</SelectItem>
                          <SelectItem value="Ativo">Ativo</SelectItem>
                          <SelectItem value="Inativo">Inativo</SelectItem>
                      </SelectContent>
                  </Select>
                   <Select value={filters.managementName} onValueChange={(v) => handleFilterChange('managementName', v)}>
                      <SelectTrigger><SelectValue placeholder="Filtrar por Gerência" /></SelectTrigger>
                      <SelectContent>
                          <SelectItem value="all">Todas as Gerências</SelectItem>
                          {managements.map(management => <SelectItem key={management.id} value={management.name}>{management.name}</SelectItem>)}
                      </SelectContent>
                  </Select>
                   <Button variant="ghost" onClick={clearFilters}>
                      <XIcon className="mr-2 h-4 w-4" />
                      Limpar Filtros
                  </Button>
              </div>
            </div>

            <Table>
                <TableHeader>
                <TableRow>
                    <TableHead>Foto</TableHead>
                    <TableHead>
                      <Button variant="ghost" onClick={() => requestSort('name')}>
                        Nome <ArrowUpDown className="ml-2 h-4 w-4" />
                      </Button>
                    </TableHead>
                    <TableHead>Planta/Projeto</TableHead>
                    <TableHead>Nome da Gerência</TableHead>
                    <TableHead>Matrícula</TableHead>
                    <TableHead>Função</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                </TableRow>
                </TableHeader>
                <TableBody>
                {loading ? (
                    <TableRow>
                        <TableCell colSpan={8} className="text-center">Carregando...</TableCell>
                    </TableRow>
                ) : paginatedEmployees.map((employee) => (
                    <TableRow key={employee.id}>
                    <TableCell>
                        <Avatar>
                        {employee.photo && <AvatarImage src={employee.photo} data-ai-hint="person" />}
                        <AvatarFallback>{employee.name.charAt(0)}</AvatarFallback>
                        </Avatar>
                    </TableCell>
                    <TableCell className="font-medium">{employee.name}</TableCell>
                    <TableCell>{employee.plantId || 'N/A'}</TableCell>
                    <TableCell>{employee.managementName || 'N/A'}</TableCell>
                    <TableCell>{employee.registration}</TableCell>
                    <TableCell>{employee.func}</TableCell>
                    <TableCell>
                        <Badge variant={employee.status === 'Ativo' ? 'default' : 'secondary'} className={employee.status === 'Ativo' ? 'bg-green-500 hover:bg-green-600' : 'bg-destructive hover:bg-destructive/90 text-destructive-foreground'}>
                          {employee.status}
                        </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                        <Button asChild variant="outline" size="icon" className="mr-2">
                            <Link href={`/dashboard/employees/${employee.id}?page=${currentPage}`}>
                                <Eye className="h-4 w-4" />
                                <span className="sr-only">Ver Detalhes</span>
                            </Link>
                        </Button>
                        <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                            <DropdownMenuItem asChild>
                                <Link href={`/dashboard/employees/form?id=${employee.id}&page=${currentPage}`}><Edit className="mr-2 h-4 w-4" />Editar</Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => openConfirmAlert(employee)} className={employee.status === 'Ativo' ? 'text-destructive' : ''}>
                               {employee.status === 'Ativo' ? 'Desativar' : 'Reativar'}
                            </DropdownMenuItem>
                            {userProfile === 'Administrador' && (
                                <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={() => openDeleteAlert(employee)} className="text-destructive">
                                        <Trash2 className="mr-2 h-4 w-4" />
                                        Excluir
                                    </DropdownMenuItem>
                                </>
                            )}
                        </DropdownMenuContent>
                        </DropdownMenu>
                    </TableCell>
                    </TableRow>
                ))}
                </TableBody>
            </Table>
        </CardContent>
         <CardFooter className="flex justify-end items-center gap-4">
          <span className="text-sm text-muted-foreground">
            Página {currentPage} de {totalPages}
          </span>
          <Button
            variant="outline"
            onClick={() => updatePage(currentPage - 1)}
            disabled={currentPage === 1}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            onClick={() => updatePage(currentPage + 1)}
            disabled={currentPage === totalPages}
          >
            Próximo
          </Button>
        </CardFooter>
      </Card>

       <Card>
        <CardHeader className="flex flex-row items-start justify-between">
          <div>
            <CardTitle>Funcionários por Função ({chartStatusFilter === 'all' ? 'Todos' : chartStatusFilter}s)</CardTitle>
            <CardDescription>Gráfico mostrando a distribuição de funcionários por função.</CardDescription>
          </div>
          <div className="w-48">
             <Select value={chartStatusFilter} onValueChange={(v) => setChartStatusFilter(v as any)}>
                <SelectTrigger><SelectValue placeholder="Filtrar por Status" /></SelectTrigger>
                <SelectContent>
                    <SelectItem value="Ativo">Ativos</SelectItem>
                    <SelectItem value="Inativo">Inativos</SelectItem>
                    <SelectItem value="all">Todos</SelectItem>
                </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={400}>
            <BarChart data={employeesByFunctionChartData} margin={{ top: 20, right: 30, left: 20, bottom: 50 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="func" angle={-45} textAnchor="end" interval={0} fontSize={12} tickFormatter={formatXAxisTick} />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="count" name="Nº de Funcionários" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]}>
                <LabelList dataKey="count" position="insideTop" className="fill-white" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
      
      <AlertDialog open={isConfirmAlertOpen} onOpenChange={setIsConfirmAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Você tem certeza?</AlertDialogTitle>
            <AlertDialogDescription>
                Esta ação irá {togglingEmployee?.status === 'Ativo' ? 'desativar' : 'reativar'} o funcionário "{togglingEmployee?.name}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleToggleStatus}>
                Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
                <AlertDialogDescription>
                    Esta ação não pode ser desfeita. Você tem certeza que deseja excluir o funcionário "{deletingEmployee?.name}"?
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteEmployee} className="bg-destructive hover:bg-destructive/90">
                    Excluir
                </AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
