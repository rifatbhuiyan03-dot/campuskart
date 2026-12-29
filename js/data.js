/**
 * CampusKart - Academic Items Dataset
 * Configured for Northern University Bangladesh (NUB) Students
 */

const INITIAL_USERS = [
  {
    id: 'usr_rifat',
    name: 'Rifat Hasan',
    studentId: '****0045',
    department: 'Computer Science & Engineering (CSE)',
    year: "3rd Year, 5th Sem",
    avatar: 'assets/MD Nayan Ahmmed.png',
    verified: true
  },
  {
    id: 'usr_ruma',
    name: 'Ruma Akter',
    studentId: '****0015',
    department: 'Computer Science & Engineering (CSE)',
    year: "2nd Year, 4th Sem",
    avatar: 'assets/Afia Afrin.png',
    verified: true
  },
  {
    id: 'usr_afia',
    name: 'Afia Afrin',
    studentId: '****0051',
    department: 'Computer Science & Engineering (CSE)',
    year: "3rd Year, 5th Sem",
    avatar: 'assets/Afia Afrin.png',
    verified: true
  },
  {
    id: 'usr_afrida',
    name: 'Afrida Maisha',
    studentId: '****0052',
    department: 'Computer Science & Engineering (CSE)',
    year: "3rd Year, 5th Sem",
    avatar: 'assets/Afrida Maisha.png',
    verified: true
  },
  {
    id: 'usr_ashik',
    name: 'Ashik',
    studentId: '****0088',
    department: 'Computer Science & Engineering (CSE)',
    year: "4th Year, 7th Sem",
    avatar: 'assets/Ashik.png',
    verified: true
  },
  {
    id: 'usr_bulbul',
    name: 'Bulbul Hasan',
    studentId: '****0092',
    department: 'Computer Science & Engineering (CSE)',
    year: "4th Year, 7th Sem",
    avatar: 'assets/Bulbul Hasan.png',
    verified: true
  },
  {
    id: 'usr_dolon',
    name: 'Dolon',
    studentId: '****0034',
    department: 'Computer Science & Engineering (CSE)',
    year: "2nd Year, 4th Sem",
    avatar: 'assets/Dolon.png',
    verified: true
  },
  {
    id: 'usr_faima',
    name: 'Faima Jaman',
    studentId: '****0045',
    department: 'Computer Science & Engineering (CSE)',
    year: "2nd Year, 4th Sem",
    avatar: 'assets/Faima Jaman.png',
    verified: true
  },
  {
    id: 'usr_tushar',
    name: 'Gaus Al Munir Tushar',
    studentId: '****0077',
    department: 'Computer Science & Engineering (CSE)',
    year: "4th Year, 7th Sem",
    avatar: 'assets/Gaus Al Munir Tushar.png',
    verified: true
  },
  {
    id: 'usr_imran',
    name: 'Imran KhanImran Khan',
    studentId: '****0065',
    department: 'Computer Science & Engineering (CSE)',
    year: "4th Year, 8th Sem",
    avatar: 'assets/Imran KhanImran Khan.png',
    verified: true
  },
  {
    id: 'usr_bappy',
    name: 'Md Bappy Bosunia',
    studentId: '****0041',
    department: 'Computer Science & Engineering (CSE)',
    year: "3rd Year, 6th Sem",
    avatar: 'assets/Md Bappy Bosunia.png',
    verified: true
  },
  {
    id: 'usr_nayan',
    name: 'MD Nayan Ahmmed',
    studentId: '****0042',
    department: 'Computer Science & Engineering (CSE)',
    year: "3rd Year, 6th Sem",
    avatar: 'assets/MD Nayan Ahmmed.png',
    verified: true
  },
  {
    id: 'usr_hanif',
    name: 'Md. Abu Hanif',
    studentId: '****0033',
    department: 'Computer Science & Engineering (CSE)',
    year: "3rd Year, 6th Sem",
    avatar: 'assets/Md. Abu Hanif.png',
    verified: true
  },
  {
    id: 'usr_anika',
    name: 'Meherun Anika',
    studentId: '****0089',
    department: 'Computer Science & Engineering (CSE)',
    year: "3rd Year, 5th Sem",
    avatar: 'assets/Meherun Anika.png',
    verified: true
  },
  {
    id: 'usr_umair',
    name: 'Mohammad Umair',
    studentId: '****0019',
    department: 'Computer Science & Engineering (CSE)',
    year: "4th Year, 7th Sem",
    avatar: 'assets/Mohammad Umair.png',
    verified: true
  },
  {
    id: 'usr_mohua',
    name: 'Mohua Khan',
    studentId: '****0027',
    department: 'Computer Science & Engineering (CSE)',
    year: "2nd Year, 4th Sem",
    avatar: 'assets/Mohua Khan.png',
    verified: true
  },
  {
    id: 'usr_parvez',
    name: 'Parvez mosaraf',
    studentId: '****0058',
    department: 'Computer Science & Engineering (CSE)',
    year: "3rd Year, 6th Sem",
    avatar: 'assets/Parvez mosaraf.png',
    verified: true
  },
  {
    id: 'usr_sumuel',
    name: 'Sumuel Tripura',
    studentId: '****0022',
    department: 'Computer Science & Engineering (CSE)',
    year: "4th Year, 7th Sem",
    avatar: 'assets/Sumuel Tripura.png',
    verified: true
  }
];

const INITIAL_ITEMS = [
  {
    id: 'item-1',
    title: 'Casio fx-991MS Scientific Calculator',
    category: 'Electronics',
    courseCode: 'MATH 201',
    condition: 'Like New',
    transaction: 'Sell',
    transactionType: 'Sell',
    price: 650,
    priceLabel: '৳650',
    originalPrice: 1250,
    currency: '৳',
    borrowRate: null,
    borrowTerms: null,
    exchangeFor: null,
    status: 'Available',
    location: 'NUB Campus Library, 2nd Floor',
    seller: {
      name: 'MD Nayan Ahmmed',
      studentId: '****0042',
      role: "Student (CSE '25)",
      avatar: 'assets/MD Nayan Ahmmed.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 4.9,
      reviewsCount: 4,
      responseTime: '< 10 mins'
    },
    image: 'assets/prod-casio-calc.jpg',
    image_url: 'assets/prod-casio-calc.jpg',
    description: 'Authentic dual-powered Casio fx-991MS 2nd Edition. Matrix, vector, differentiation and equation solving fully working. Original slide-on hard case included. Perfect for MATH 101, MATH 201, and Engineering midterms.',
    datePosted: 'Today, 2:30 PM',
    views: 48,
    isFeatured: true,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-2',
    title: 'Discrete Mathematics and Its Applications (Kenneth H. Rosen)',
    category: 'Textbooks',
    courseCode: 'CSE 103',
    condition: 'Good',
    transaction: 'Borrow',
    transactionType: 'Borrow',
    price: 30,
    priceLabel: '৳30 / week',
    currency: '৳',
    borrowRate: '৳30 / week',
    borrowTerms: '৳150 refundable deposit upon exam completion',
    exchangeFor: null,
    status: 'Available',
    location: 'Building A, Ground Floor Student Lounge',
    seller: {
      name: 'Afia Afrin',
      studentId: '****0051',
      role: "Student (CSE '26)",
      avatar: 'assets/Afia Afrin.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 5.0,
      reviewsCount: 5,
      responseTime: '< 15 mins'
    },
    image: 'assets/hero-books-stack.png',
    image_url: 'assets/hero-books-stack.png',
    description: '7th Global Edition in great condition with no torn pages. Helpful pencil markings for key chapter problems in graph theory, logic propositions, and set theory. Ideal for CSE 103 preparation.',
    datePosted: '1 day ago',
    views: 84,
    isFeatured: true,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-3',
    title: 'Digital Logic Design Breadboard with IC 7408, 7432, 7404 Kit',
    category: 'Electronics',
    courseCode: 'CSE 123',
    condition: 'Like New',
    transaction: 'Borrow',
    transactionType: 'Borrow',
    price: 50,
    priceLabel: '৳50 / week',
    currency: '৳',
    borrowRate: '৳50 / week',
    borrowTerms: 'Return all 12 IC chips and jumper wires intact',
    exchangeFor: null,
    status: 'Available',
    location: 'NUB Digital Electronics Lab, 4th Floor',
    seller: {
      name: 'Gaus Al Munir Tushar',
      studentId: '****0077',
      role: "Student (CSE '25)",
      avatar: 'assets/Gaus Al Munir Tushar.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 4.8,
      reviewsCount: 3,
      responseTime: '< 10 mins'
    },
    image: 'assets/hero-breadboard.png',
    image_url: 'assets/hero-breadboard.png',
    description: 'Complete DLD hardware kit: Full-size solderless breadboard, 5V regulator module, LED indicators, switches, plus AND (7408), OR (7432), NOT (7404), NAND (7400), and XOR (7486) logic ICs with rainbow jumper wires.',
    datePosted: '3 hours ago',
    views: 62,
    isFeatured: true,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-4',
    title: 'CSE 3373 Operating Systems Notes & Solved Midterm Kit',
    category: 'Virtual Product',
    courseCode: 'CSE 3373',
    condition: 'Like New',
    isVirtual: true,
    virtualCategory: 'Study Notes & PDFs',
    transaction: 'Exchange',
    transactionType: 'Exchange',
    price: 0,
    priceLabel: 'Trade Item',
    currency: '৳',
    borrowRate: null,
    borrowTerms: null,
    exchangeFor: 'CSE 311 (Database Systems) complete notes or lab manual',
    status: 'Available',
    location: 'Ashkona Campus Study Zone / Library Ground Floor',
    seller: {
      name: 'Md Bappy Bosunia',
      studentId: '****0041',
      role: "Student (CSE '25)",
      avatar: 'assets/Md Bappy Bosunia.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 4.9,
      reviewsCount: 4,
      responseTime: '< 10 mins'
    },
    image: 'assets/hero-notebook-spiral.png',
    image_url: 'assets/hero-notebook-spiral.png',
    description: 'Comprehensive spiral-bound handwritten lecture notes for CSE 3373 Operating Systems. Covers Process Synchronization, Semaphores, Deadlock Avoidance (Banker\'s Algorithm), CPU Scheduling algorithms (SJF, Round Robin), and Virtual Memory Paging. Includes past 4 semesters of solved NUB midterm & final exams with faculty answer keys.',
    datePosted: 'Today, 11:00 AM',
    views: 65,
    isFeatured: true,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-5',
    title: 'Drafting T-Scale & Engineering Drawing Set',
    category: 'Stationery & Supplies',
    courseCode: 'ENG 101',
    condition: 'Good',
    transaction: 'Sell',
    transactionType: 'Sell',
    price: 300,
    priceLabel: '৳300',
    currency: '৳',
    borrowRate: null,
    borrowTerms: null,
    exchangeFor: null,
    status: 'Available',
    location: 'Architecture & Civil Dept Corridor',
    seller: {
      name: 'Meherun Anika',
      studentId: '****0089',
      role: "Student (CSE '26)",
      avatar: 'assets/Meherun Anika.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 5.0,
      reviewsCount: 3,
      responseTime: '< 15 mins'
    },
    image: 'assets/prod-drafting-set.jpg',
    image_url: 'assets/prod-drafting-set.jpg',
    description: '24-inch clear acrylic drafting T-Square, 30/60 and 45 degree set squares, circle template stencil, and Rotring-compatible compass box. Everything needed for first-year Engineering Drawing courses.',
    datePosted: '4 hours ago',
    views: 39,
    isFeatured: true,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-6',
    title: 'VLSI Design & CMOS Circuit Implementation Kit',
    category: 'Electronics',
    courseCode: 'CSE 412',
    condition: 'Brand New',
    transaction: 'Sell',
    transactionType: 'Sell',
    price: 1200,
    priceLabel: '৳1200',
    currency: '৳',
    borrowRate: null,
    borrowTerms: null,
    exchangeFor: null,
    status: 'Available',
    location: 'VLSI Simulation Lab, 5th Floor',
    seller: {
      name: 'Mohammad Umair',
      studentId: '****0019',
      role: "Student (CSE '25)",
      avatar: 'assets/Mohammad Umair.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 4.8,
      reviewsCount: 3,
      responseTime: '< 10 mins'
    },
    image: 'assets/hero-arduino-kit.png',
    image_url: 'assets/hero-arduino-kit.png',
    description: 'Brand new unopened CMOS layout and inverter circuit breadboard modules with Microwind manual and MOSFET components. Ideal for VLSI final lab projects and stick diagram assignments.',
    datePosted: '5 hours ago',
    views: 73,
    isFeatured: true,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-9',
    title: 'Dorm Room Ergonomic LED Desk Lamp with USB Charging Port',
    category: 'Appliances',
    courseCode: 'General',
    condition: 'Like New',
    transaction: 'Sell',
    transactionType: 'Sell',
    price: 450,
    priceLabel: '৳450',
    currency: '৳',
    borrowRate: null,
    borrowTerms: null,
    exchangeFor: null,
    status: 'Sold',
    location: 'North Campus Hall Gate / Reception',
    seller: {
      name: 'Dolon',
      studentId: '****0034',
      role: "Student (CSE '26)",
      avatar: 'assets/Dolon.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 5.0,
      reviewsCount: 3,
      responseTime: '< 15 mins'
    },
    image: 'assets/prod-desk-lamp.jpg',
    image_url: 'assets/prod-desk-lamp.jpg',
    description: 'Warm & cool daylight adjustable dimmable LED desk lamp. Includes 5V 2A USB mobile phone charging port. Ideal for late-night programming assignments and exam revision.',
    datePosted: 'Yesterday',
    views: 52,
    isFeatured: false,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-11',
    title: 'Microprocessor & Assembly 8086 Complete Lab Manual',
    category: 'Stationery & Supplies',
    courseCode: 'CSE 211',
    condition: 'Like New',
    transaction: 'Borrow',
    transactionType: 'Borrow',
    price: 40,
    priceLabel: '৳40 / week',
    currency: '৳',
    borrowRate: '৳40 / week',
    borrowTerms: 'Handle with care, return before final lab exam',
    exchangeFor: null,
    status: 'Available',
    location: 'Hardware Lab, 3rd Floor',
    seller: {
      name: 'Parvez mosaraf',
      studentId: '****0058',
      role: "Student (CSE '25)",
      avatar: 'assets/Parvez mosaraf.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 4.9,
      reviewsCount: 3,
      responseTime: '< 15 mins'
    },
    image: 'assets/prod-microprocessor-manual.jpg',
    image_url: 'assets/prod-microprocessor-manual.jpg',
    description: 'Step-by-step assembly coding guide for emu8086 with solved lab tasks: array manipulation, string reversal, arithmetic calculations, and DOS interrupt subroutines.',
    datePosted: '2 days ago',
    views: 58,
    isFeatured: false,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-12',
    title: 'Database System Concepts (Silberschatz, Korth & Sudarshan)',
    category: 'Textbooks',
    courseCode: 'CSE 311',
    condition: 'Good',
    transaction: 'Sell',
    transactionType: 'Sell',
    price: 420,
    priceLabel: '৳420',
    currency: '৳',
    borrowRate: null,
    borrowTerms: null,
    exchangeFor: null,
    status: 'Available',
    location: 'Building B Student Common Room',
    seller: {
      name: 'Faima Jaman',
      studentId: '****0045',
      role: "Student (CSE '26)",
      avatar: 'assets/Faima Jaman.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 5.0,
      reviewsCount: 4,
      responseTime: '< 10 mins'
    },
    image: 'assets/prod-database-book.jpg',
    image_url: 'assets/prod-database-book.jpg',
    description: '6th International Edition. Relational algebra, SQL queries, normalization up to BCNF, ER diagrams, transaction management, and concurrency control. Essential for CSE 311.',
    datePosted: '3 days ago',
    views: 77,
    isFeatured: false,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-13',
    title: 'Data Structures & Algorithm Analysis in C++ (Mark Allen Weiss)',
    category: 'Textbooks',
    courseCode: 'CSE 111',
    condition: 'Like New',
    transaction: 'Borrow',
    transactionType: 'Borrow',
    price: 20,
    priceLabel: '৳20 / week',
    currency: '৳',
    borrowRate: '৳20 / week',
    borrowTerms: 'Return after midterm',
    exchangeFor: null,
    status: 'Available',
    location: 'NUB Central Cafeteria Area',
    seller: {
      name: 'Imran KhanImran Khan',
      studentId: '****0065',
      role: "Student (CSE '25)",
      avatar: 'assets/Imran KhanImran Khan.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 4.8,
      reviewsCount: 3,
      responseTime: '< 20 mins'
    },
    image: 'assets/prod-dsa-book.jpg',
    image_url: 'assets/prod-dsa-book.jpg',
    description: 'Standard textbook for CSE 111. Covers linked lists, stacks, queues, binary search trees, AVL trees, heaps, hashing, sorting algorithms and time complexity analysis.',
    datePosted: 'Yesterday',
    views: 64,
    isFeatured: false,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-14',
    title: 'Electrical Circuits Solved Exam Bank & Formula Sheet Bundle',
    category: 'Virtual Product',
    courseCode: 'EEE 101',
    condition: 'Like New',
    isVirtual: true,
    virtualCategory: 'Exam Banks',
    transaction: 'Exchange',
    transactionType: 'Exchange',
    price: 0,
    priceLabel: 'Trade Item',
    currency: '৳',
    borrowRate: null,
    borrowTerms: null,
    exchangeFor: 'CSE 213 Object Oriented Programming Java Notes',
    status: 'Available',
    location: 'Ashkona Campus Study Pavilion',
    seller: {
      name: 'Mohua Khan',
      studentId: '****0027',
      role: "Student (CSE '26)",
      avatar: 'assets/Mohua Khan.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 5.0,
      reviewsCount: 2,
      responseTime: '< 15 mins'
    },
    image: 'assets/prod-exam-bank-notes.jpg',
    image_url: 'assets/prod-exam-bank-notes.jpg',
    description: 'Complete set of handwritten notes and solved midterm/final question papers from the last 5 semesters for EEE 101. Includes step-by-step mesh, nodal, Norton, and Thevenin solutions.',
    datePosted: '3 days ago',
    views: 49,
    isFeatured: false,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-15',
    title: 'High-Precision Electronic Digital Vernier Caliper & Micrometer',
    category: 'Accessories',
    courseCode: 'PHY 101',
    condition: 'Brand New',
    transaction: 'Sell',
    transactionType: 'Sell',
    price: 350,
    priceLabel: '৳350',
    currency: '৳',
    borrowRate: null,
    borrowTerms: null,
    exchangeFor: null,
    status: 'Available',
    location: 'Physics Lab Hall, 3rd Floor',
    seller: {
      name: 'Sumuel Tripura',
      studentId: '****0022',
      role: "Student (CSE '25)",
      avatar: 'assets/Sumuel Tripura.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 4.9,
      reviewsCount: 3,
      responseTime: '< 15 mins'
    },
    image: 'assets/prod-vernier-caliper.jpg',
    image_url: 'assets/prod-vernier-caliper.jpg',
    description: '6-inch / 150mm LCD digital vernier caliper with 0.01mm resolution and screw gauge micrometer. Includes protective hard storage case and spare LR44 battery. Ideal for Physics 101 lab experiments.',
    datePosted: '4 days ago',
    views: 53,
    isFeatured: false,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-16',
    title: 'Artificial Intelligence: A Modern Approach (Stuart Russell)',
    category: 'Textbooks',
    courseCode: 'CSE 412',
    condition: 'Like New',
    transaction: 'Sell',
    transactionType: 'Sell',
    price: 550,
    priceLabel: '৳550',
    currency: '৳',
    borrowRate: null,
    borrowTerms: null,
    exchangeFor: null,
    status: 'Available',
    location: 'CSE Department Faculty Corridor',
    seller: {
      name: 'Ashik',
      studentId: '****0088',
      role: "Student (CSE '25)",
      avatar: 'assets/Ashik.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 4.8,
      reviewsCount: 4,
      responseTime: '< 10 mins'
    },
    image: 'assets/prod-ai-book.jpg',
    image_url: 'assets/prod-ai-book.jpg',
    description: '3rd Global Edition Pearson. Covers uninformed/informed search (A*, heuristic), game playing (Minimax, Alpha-Beta pruning), propositional logic, probabilistic reasoning, and machine learning.',
    datePosted: '5 days ago',
    views: 81,
    isFeatured: false,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-17',
    title: 'Aluminum Ergonomic Laptop Stand & 15.6" Padded Sleeve',
    category: 'Accessories',
    courseCode: 'General',
    condition: 'Like New',
    transaction: 'Sell',
    transactionType: 'Sell',
    price: 480,
    priceLabel: '৳480',
    currency: '৳',
    borrowRate: null,
    borrowTerms: null,
    exchangeFor: null,
    status: 'Available',
    location: 'NUB Ashkona Cafeteria',
    seller: {
      name: 'Rifat Hasan',
      studentId: '****0045',
      role: "Student (CSE '25)",
      avatar: 'assets/MD Nayan Ahmmed.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 4.9,
      reviewsCount: 5,
      responseTime: '< 10 mins'
    },
    image: 'assets/prod-laptop-stand.jpg',
    image_url: 'assets/prod-laptop-stand.jpg',
    description: 'Foldable 6-angle aluminum alloy laptop riser with matching water-resistant 15.6-inch sleeve. Great for long lab coding sessions.',
    datePosted: 'Today, 1:15 PM',
    views: 44,
    isFeatured: true,
    activeRequest: null,
    borrowDetails: null
  },
  {
    id: 'item-18',
    title: 'Compact 1.2L Hostel Electric Kettle & Study Mug Set',
    category: 'Appliances',
    courseCode: 'General',
    condition: 'Good',
    transaction: 'Sell',
    transactionType: 'Sell',
    price: 0,
    priceLabel: 'FREE',
    currency: '৳',
    borrowRate: null,
    borrowTerms: null,
    exchangeFor: null,
    status: 'Available',
    location: 'North Campus Hall Gate',
    seller: {
      name: 'Ruma Akter',
      studentId: '****0015',
      role: "Student (CSE '26)",
      avatar: 'assets/Afia Afrin.png',
      department: 'Computer Science & Engineering (CSE)',
      rating: 5.0,
      reviewsCount: 4,
      responseTime: '< 10 mins'
    },
    image: 'assets/prod-electric-kettle.jpg',
    image_url: 'assets/prod-electric-kettle.jpg',
    description: 'Graduating student donation! Clean stainless steel 1.2L electric kettle with auto shut-off, ideal for dorm coffee & late-night exam prep.',
    datePosted: 'Today, 4:00 PM',
    views: 72,
    isFeatured: true,
    activeRequest: null,
    borrowDetails: null
  }
];

const INITIAL_REVIEWS = [
  {
    id: "rev-101",
    sellerId: "****0042", // MD Nayan Ahmmed
    sellerName: "MD Nayan Ahmmed",
    reviewerId: "****0051",
    reviewerName: "Afia Afrin",
    reviewerAvatar: "assets/Afia Afrin.png",
    reviewerDept: "CSE '26",
    rating: 5,
    comment: "Super reliable peer lender! Borrowed the Casio fx-991MS calculator for my MATH 201 midterm exam. Handover at the central library was quick and exactly on time.",
    date: "2 days ago",
    itemTitle: "Casio fx-991MS Scientific Calculator",
    transactionType: "Borrowed",
    badge: "Verified Return"
  },
  {
    id: "rev-102",
    sellerId: "****0077", // Gaus Al Munir Tushar
    sellerName: "Gaus Al Munir Tushar",
    reviewerId: "****0033",
    reviewerName: "Md. Abu Hanif",
    reviewerAvatar: "assets/Md. Abu Hanif.png",
    reviewerDept: "CSE '25",
    rating: 5,
    comment: "The DLD Breadboard kit had all 12 IC chips neatly organized with clear labels. Saved me from having to buy a whole expensive lab kit for CSE 123!",
    date: "5 days ago",
    itemTitle: "Digital Logic Design Breadboard with IC Kit",
    transactionType: "Borrowed",
    badge: "Verified Return"
  },
  {
    id: "rev-103",
    sellerId: "****0092", // Bulbul Hasan
    sellerName: "Bulbul Hasan",
    reviewerId: "****0019",
    reviewerName: "Mohammad Umair",
    reviewerAvatar: "assets/Mohammad Umair.png",
    reviewerDept: "CSE '25",
    rating: 5,
    comment: "Bought Boylestad Introductory Circuit Analysis. Clean condition with transparent plastic book cover, very fair price for NUB juniors.",
    date: "1 week ago",
    itemTitle: "Introductory Circuit Analysis (Boylestad)",
    transactionType: "Purchased",
    badge: "Verified Buyer"
  },
  {
    id: "rev-104",
    sellerId: "****0051", // Afia Afrin
    sellerName: "Afia Afrin",
    reviewerId: "****0042",
    reviewerName: "MD Nayan Ahmmed",
    reviewerAvatar: "assets/MD Nayan Ahmmed.png",
    reviewerDept: "CSE '25",
    rating: 5,
    comment: "Discrete Mathematics Rosen textbook was in pristine shape with helpful highlighted exercises. Smooth handover at Building A student lounge.",
    date: "3 days ago",
    itemTitle: "Discrete Mathematics (Kenneth H. Rosen)",
    transactionType: "Borrowed",
    badge: "Verified Return"
  },
  {
    id: "rev-105",
    sellerId: "****0089", // Meherun Anika
    sellerName: "Meherun Anika",
    reviewerId: "****0041",
    reviewerName: "Md Bappy Bosunia",
    reviewerAvatar: "assets/Md Bappy Bosunia.png",
    reviewerDept: "CSE '25",
    rating: 5,
    comment: "Drafting T-scale and drawing kit was complete and well preserved. Helped immensely for my first-year engineering drawing lab.",
    date: "1 week ago",
    itemTitle: "Drafting T-Scale & Engineering Drawing Set",
    transactionType: "Purchased",
    badge: "Verified Buyer"
  },
  {
    id: "rev-106",
    sellerId: "****0034", // Dolon
    sellerName: "Dolon",
    reviewerId: "****0052",
    reviewerName: "Afrida Maisha",
    reviewerAvatar: "assets/Afrida Maisha.png",
    reviewerDept: "CSE '26",
    rating: 5,
    comment: "LED Desk Lamp works perfectly for dorm study nights. USB port charges mobile phone quickly. Highly recommended peer seller on campus!",
    date: "2 weeks ago",
    itemTitle: "Dorm Room Ergonomic LED Desk Lamp",
    transactionType: "Purchased",
    badge: "Verified Buyer"
  }
];

const CATEGORIES = [
  'All Categories',
  'Textbooks',
  'Stationery & Supplies',
  'Appliances',
  'Accessories',
  'Electronics',
  'Virtual Product',
  'Food & Snacks'
];

const POPULAR_COURSES = [
  'All Courses',
  'CSE 103',
  'CSE 111',
  'CSE 123',
  'CSE 211',
  'CSE 311',
  'CSE 315',
  'CSE 323',
  'CSE 3373',
  'CSE 412',
  'MATH 101',
  'MATH 201',
  'EEE 101',
  'EEE 163',
  'ENG 101',
  'PHY 101'
];

const COURSE_CODES = [
  'All Courses',
  'CSE 101', 'CSE 103', 'CSE 111', 'CSE 123', 'CSE 211', 'CSE 213',
  'CSE 221', 'CSE 311', 'CSE 315', 'CSE 323', 'CSE 3373', 'CSE 412', 'MATH 101',
  'MATH 201', 'EEE 101', 'EEE 163', 'ENG 101', 'BBA 101',
  'BBA 202', 'CHEM 121', 'PHY 101', 'General'
];

// Aliases matching user requirements
const mockUsers = INITIAL_USERS;
const mockItems = INITIAL_ITEMS;
const DEFAULT_ITEMS = INITIAL_ITEMS;

function getStudentInitials(name) {
  if (!name || typeof name !== 'string') return 'NUB';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NB';
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getStudentAvatarFallback(name) {
  const initials = getStudentInitials(name);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#f97316"/><stop offset="100%" stop-color="#ea580c"/></linearGradient></defs><rect width="100" height="100" rx="50" fill="url(#g)"/><text x="50%" y="54%" text-anchor="middle" dy=".3em" fill="#ffffff" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-weight="bold" font-size="36">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// Window Exports for global availability
if (typeof window !== 'undefined') {
  window.INITIAL_USERS = INITIAL_USERS;
  window.INITIAL_ITEMS = INITIAL_ITEMS;
  window.DEFAULT_ITEMS = INITIAL_ITEMS;
  window.mockUsers = INITIAL_USERS;
  window.mockItems = INITIAL_ITEMS;
  window.INITIAL_REVIEWS = INITIAL_REVIEWS;
  window.CATEGORIES = CATEGORIES;
  window.POPULAR_COURSES = POPULAR_COURSES;
  window.COURSE_CODES = COURSE_CODES;
  window.getStudentInitials = getStudentInitials;
  window.getStudentAvatarFallback = getStudentAvatarFallback;
}
