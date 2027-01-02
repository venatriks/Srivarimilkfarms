import { calculatePack, packConfig, requiresApproval, setPackConfig } from '../lib/productPacks.mjs';
import { fetchOrderPacks } from '../lib/orderPacks.mjs';
import { API_BASE_URL } from '../lib/apiConfig';
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback
} from 'react';

import { useNavigate } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { istDate, istDateTime } from '../lib/istDate';

const AppContext = createContext(null);

const IDLE_TIMEOUT_MS = 30 * 60 * 1000;

// True when the website runs as the installed app (home screen icon).
const isInstalledApp = () => {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches
    || window.matchMedia?.('(display-mode: fullscreen)').matches
    || window.navigator.standalone === true;
};

const DEFAULT_DELIVERY_SLOT = '6:30 AM - 8:30 AM';

const generateUuid = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

const formatDate = value => {
  if (!value) return '';

  try {
    return String(value).split('T')[0];
  } catch {
    return '';
  }
};

const mapProduct = (p, available) => ({
  id: p.id,
  name: p.name || '',
  category: p.category || '',
  price: Number(p.price || 0),
  unit: p.unit || '',
  rating: Number(p.rating || 5),
  reviewsCount: Number(p.reviews_count || 0),

  image:
    p.image &&
      (
        p.image.startsWith('http') ||
        p.image.startsWith('/') ||
        p.image.startsWith('data:')
      )
      ? p.image
      : `${import.meta.env.BASE_URL}${p.image || ''}`,

  badge: p.badge || '',
  description: p.description || '',
  inStock: p.in_stock !== false,
  stockCount: Number(p.stock_count || 0),
  // Stock not promised to open orders or upcoming subscription deliveries.
  availableStock: Number(available?.[p.id] ?? p.stock_count ?? 0),
  baseUnit: packConfig(p.id)?.unit || '',
  approvalRequired: requiresApproval(p.id),
  subscriptionAvailable: p.subscription_available !== false,
  labParameters: p.lab_parameters || {},
  nutritionalInfo: p.nutritional_info || {}
});

const mapSubscription = ({
  subscription,
  product,
  customer,
  currentUser
}) => {
  const isCurrentUser =
    subscription.user_id === currentUser?.id;

  return {
    id: subscription.id,

    subscriptionNumber: subscription.subscription_number || null,
    adminRemovedAt: subscription.admin_removed_at || null,

    userId: subscription.user_id,

    customerName:
      customer?.name ||
      (isCurrentUser ? currentUser?.name : '') ||
      'Customer',

    customerEmail:
      customer?.email ||
      (isCurrentUser ? currentUser?.email : '') ||
      '',

    customerPhone:
      customer?.phone ||
      (isCurrentUser ? currentUser?.phone : '') ||
      '',

    customerAddress:
      customer?.address ||
      (isCurrentUser ? currentUser?.address : '') ||
      '',

    productId: subscription.product_id,

    productName:
      product?.name ||
      'Milk Product',

    unit:
      product?.unit ||
      'Liter',

    quantity:
      Number(subscription.quantity || 0),

    packSize: subscription.pack_size ?? null,
    packCount: subscription.pack_count ?? null,

    /*
     * Database stores "daily".
     * UI gets a friendly display value as well.
     */
    frequency:
      subscription.frequency || 'daily',

    frequencyLabel:
      subscription.frequency === 'daily'
        ? 'Daily Morning'
        : subscription.frequency || 'Daily Morning',

    deliverySlot:
      subscription.delivery_slot ||
      DEFAULT_DELIVERY_SLOT,

    status:
      subscription.status ||
      'Active',

    // Billing plan selected by the customer
    billingType:
      subscription.billing_type || null,

    planDays:
      subscription.plan_days == null
        ? null
        : Number(subscription.plan_days),

    // Admin approval state
    approvalStatus:
      subscription.approval_status || null,

    startDate:
      subscription.start_date,

    pricePerDay:
      Number(subscription.price_per_day || 0),

    bottlesExchanged:
      Number(subscription.bottles_exchanged || 0),

    createdAt:
      subscription.created_at
  };
};

export const AppProvider = ({ children }) => {
  const navigate = useNavigate();

  /*
   * ------------------------------------------------------------
   * APPLICATION STATE
   * ------------------------------------------------------------
   */

  const [products, setProducts] = useState([]);

  const [supabaseActive, setSupabaseActive] =
    useState(false);

  const [dbUsers, setDbUsers] = useState([]);

  const [user, setUser] = useState(null);

  const [authLoading, setAuthLoading] =
    useState(true);

  const [authReady, setAuthReady] =
    useState(false);

  const idleTimerRef = useRef(null);
  const legacyCheckoutAttemptRef = useRef(null);

  const [cart, setCart] = useState([]);

  const [cartOpen, setCartOpen] =
    useState(false);

  const [checkoutOpen, setCheckoutOpen] =
    useState(false);

  const [selectedLabProduct, setSelectedLabProduct] =
    useState(null);

  /*
   * IMPORTANT:
   * This is the SAME subscriptions state that the
   * existing Admin Dashboard should use for its
   * Daily Milk Subscriptions / 5 AM Roster.
   */
  const [subscriptions, setSubscriptions] =
    useState([]);

  const [orders, setOrders] =
    useState([]);

  const [distributionList, setDistributionList] =
    useState([]);

  const [contactQueries, setContactQueries] =
    useState([]);

  const [employees, setEmployees] =
    useState([]);

  const [oneTimeOrders, setOneTimeOrders] =
    useState([]);

  const [dbLogs, setDbLogs] =
    useState([]);

  const [toast, setToast] =
    useState(null);

  /*
   * ------------------------------------------------------------
   * TOAST
   * ------------------------------------------------------------
   */

  const showToast = useCallback(
    (message, type = 'success') => {
      setToast({
        message,
        type
      });

      window.setTimeout(() => {
        setToast(null);
      }, 3500);
    },
    []
  );

  /*
   * ------------------------------------------------------------
   * AUTHENTICATED USER
   * ------------------------------------------------------------
   */

  const loadAuthenticatedProfile = useCallback(
    async authUser => {
      if (!authUser) {
        setUser(null);
        setAuthLoading(false);
        return null;
      }

      try {
        let profile = null;

        /*
         * First lookup by Auth UUID.
         */
        const byId =
          await supabase
            .from('profiles')
            .select('*')
            .eq('id', authUser.id)
            .maybeSingle();

        if (byId.error) {
          console.error(
            'Unable to load profile by ID:',
            byId.error
          );

          setUser(null);
          setAuthLoading(false);

          return null;
        }

        profile = byId.data;

        /*
         * Fallback lookup by email.
         */
        if (!profile && authUser.email) {
          const byEmail =
            await supabase
              .from('profiles')
              .select('*')
              .eq(
                'email',
                authUser.email.toLowerCase()
              )
              .maybeSingle();

          if (byEmail.error) {
            console.error(
              'Unable to load profile by email:',
              byEmail.error
            );

            setUser(null);
            setAuthLoading(false);

            return null;
          }

          profile = byEmail.data;
        }

        if (
          !profile ||
          ['Deleted', 'Inactive'].includes(
            profile.status
          )
        ) {
          await supabase.auth.signOut();

          setUser(null);
          setAuthLoading(false);

          return null;
        }

        const userRole =
          profile.role ||
          authUser.user_metadata?.role ||
          'customer';

        const loggedInUser = {
          id:
            profile.id ||
            authUser.id,

          name:
            profile.name ||
            authUser.user_metadata?.name ||
            authUser.email,

          email:
            profile.email ||
            authUser.email,

          phone:
            profile.phone ||
            authUser.user_metadata?.phone ||
            '',

          address:
            profile.address ||
            authUser.user_metadata?.address ||
            '',

          role: userRole,

          walletBalance:
            Number(
              profile.wallet_balance ??
              (userRole === 'admin'
                ? 50000
                : 1000)
            ),

          status:
            profile.status ||
            'Active'
        };

        setUser(loggedInUser);
        setAuthLoading(false);

        return loggedInUser;
      } catch (error) {
        console.error(
          'Auth profile restoration error:',
          error
        );

        setUser(null);
        setAuthLoading(false);

        return null;
      }
    },
    []
  );

  /*
   * ------------------------------------------------------------
   * SUPABASE SESSION RESTORE
   * ------------------------------------------------------------
   */

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setSupabaseActive(false);
      setUser(null);
      setAuthLoading(false);
      setAuthReady(true);

      return undefined;
    }

    setSupabaseActive(true);

    let mounted = true;

    const restoreSession = async () => {
      try {
        const {
          data,
          error
        } = await supabase.auth.getSession();

        if (error) {
          console.error(
            'Unable to restore Supabase session:',
            error
          );

          if (mounted) {
            setUser(null);
            setAuthLoading(false);
            setAuthReady(true);
          }

          return;
        }

        if (!mounted) return;

        await loadAuthenticatedProfile(
          data?.session?.user || null
        );

        if (mounted) {
          setAuthReady(true);
        }
      } catch (error) {
        console.error(
          'Supabase session restoration failed:',
          error
        );

        if (mounted) {
          setUser(null);
          setAuthLoading(false);
          setAuthReady(true);
        }
      }
    };

    restoreSession();

    const {
      data: authListener
    } =
      supabase.auth.onAuthStateChange(
        (_event, session) => {
          window.setTimeout(async () => {
            if (!mounted) return;

            await loadAuthenticatedProfile(
              session?.user || null
            );

            if (mounted) {
              setAuthReady(true);
            }
          }, 0);
        }
      );

    return () => {
      mounted = false;

      authListener?.subscription?.unsubscribe();
    };
  }, [loadAuthenticatedProfile]);

  /*
   * ------------------------------------------------------------
   * AUDIT LOG
   * ------------------------------------------------------------
   */

  const logAction = useCallback(
    async (action, description) => {
      if (!isSupabaseConfigured()) {
        return false;
      }

      try {
        const {
          data: authData
        } =
          await supabase.auth.getUser();

        const authUser =
          authData?.user;

        if (!authUser) {
          return false;
        }

        const {
          data,
          error
        } =
          await supabase
            .from('audit_logs')
            .insert({
              actor_id: authUser.id,
              action,
              description,
              timestamp:
                new Date().toISOString()
            })
            .select('*')
            .single();

        if (error) {
          console.error(
            'Supabase audit log error:',
            error
          );

          return false;
        }

        if (data) {
          setDbLogs(prev => [
            {
              id: data.id,
              action: data.action,
              description:
                data.description,
              timestamp:
                data.timestamp
                  ? istDateTime(data.timestamp)
                  : ''
            },
            ...prev
          ].slice(0, 50));
        }

        return true;
      } catch (error) {
        console.error(
          'Audit logging exception:',
          error
        );

        return false;
      }
    },
    []
  );

  /*
   * ------------------------------------------------------------
   * PRODUCTS
   * ------------------------------------------------------------
   */

  const fetchProducts =
    useCallback(async () => {
      const [
        { data, error },
        packs,
        availability
      ] = await Promise.all([
        supabase
          .from('products')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('product_pack_config')
          .select('product_id,base_unit,allowed_sizes,approval_required'),
        supabase.rpc('smf_product_availability')
      ]);

      if (error) {
        console.error(
          'Error fetching products:',
          error
        );

        return;
      }

      // Built-in packs and physical stock are used if either lookup fails.
      if (packs.error) console.warn('Pack settings unavailable', packs.error.code);
      else setPackConfig(packs.data);
      if (availability.error) console.warn('Availability unavailable', availability.error.code);

      const available = Object.fromEntries(
        (availability.data || []).map(row => [row.product_id, row.available_stock])
      );
      setProducts((data || []).map(p => mapProduct(p, available)));
    }, []);



  // Load public products for every visitor, including logged-out users.
  useEffect(() => {
    if (!isSupabaseConfigured()) {
      return undefined;
    }

    fetchProducts();
  }, [fetchProducts]);

  /*
   * ------------------------------------------------------------
   * PROFILES
   * ------------------------------------------------------------
   */

  const fetchProfiles =
    useCallback(async () => {
      const {
        data,
        error
      } =
        await supabase
          .from('profiles')
          .select('*')
          .order(
            'created_at',
            {
              ascending: false
            }
          );

      if (error) {
        console.error(
          'Error fetching profiles:',
          error
        );

        return;
      }

      setDbUsers(
        (data || []).map(profile => ({
          id: profile.id,
          name: profile.name || '',
          email: profile.email || '',
          phone: profile.phone || '',
          role:
            profile.role ||
            'customer',
          address:
            profile.address || '',
          walletBalance:
            Number(
              profile.wallet_balance ??
              1000
            ),
          subscriptionActive:
            profile.subscription_active ??
            true,
          status:
            profile.status ||
            'Active',
          createdAt:
            formatDate(
              profile.created_at
            )
        }))
      );
    }, []);

  /*
   * ------------------------------------------------------------
   * SUBSCRIPTIONS
   *
   * THIS IS THE IMPORTANT PART FOR:
   *
   * Admin Daily Milk Subscriptions
   * Admin 5 AM Roster
   *
   * Data comes directly from:
   * public.subscriptions
   * ------------------------------------------------------------
   */

  const fetchSubscriptions =
    useCallback(async () => {
      try {
        if (!user?.id) {
          setSubscriptions([]);
          return;
        }

        /*
         * Admin:
         * fetch ALL subscriptions.
         *
         * Customer:
         * fetch ONLY their own subscriptions.
         */
        let query =
          supabase
            .from('subscriptions')
            .select('*')
            .order(
              'created_at',
              {
                ascending: false
              }
            );

        if (user.role !== 'admin') {
          query =
            query.eq(
              'user_id',
              user.id
            );
        }

        const {
          data:
          subscriptionRows,
          error:
          subscriptionError
        } = await query;

        if (subscriptionError) {
          console.error(
            'Error fetching subscriptions from Supabase:',
            subscriptionError
          );

          return;
        }

        const rows =
          subscriptionRows || [];

        if (!rows.length) {
          setSubscriptions([]);
          return;
        }

        /*
         * ------------------------------------------------------
         * LOAD PRODUCT INFORMATION
         * ------------------------------------------------------
         */

        const productIds =
          [
            ...new Set(
              rows
                .map(
                  row =>
                    row.product_id
                )
                .filter(Boolean)
            )
          ];

        let productsById = {};

        if (productIds.length) {
          const {
            data:
            productRows,
            error:
            productError
          } =
            await supabase
              .from('products')
              .select(
                'id,name,unit,price'
              )
              .in(
                'id',
                productIds
              );

          if (productError) {
            console.error(
              'Error fetching subscription products:',
              productError
            );
          } else {
            productsById =
              Object.fromEntries(
                (productRows || []).map(
                  product => [
                    String(
                      product.id
                    ),
                    product
                  ]
                )
              );
          }
        }

        /*
         * ------------------------------------------------------
         * LOAD CUSTOMER PROFILES FOR ADMIN
         * ------------------------------------------------------
         */

        let profilesById = {};

        if (
          user.role === 'admin'
        ) {
          const userIds =
            [
              ...new Set(
                rows
                  .map(
                    row =>
                      row.user_id
                  )
                  .filter(Boolean)
              )
            ];

          if (userIds.length) {
            const {
              data:
              profileRows,
              error:
              profileError
            } =
              await supabase
                .from('profiles')
                .select(
                  'id,name,email,phone,address'
                )
                .in(
                  'id',
                  userIds
                );

            if (profileError) {
              console.error(
                'Error fetching subscription customer profiles:',
                profileError
              );
            } else {
              profilesById =
                Object.fromEntries(
                  (
                    profileRows ||
                    []
                  ).map(
                    profile => [
                      String(
                        profile.id
                      ),
                      profile
                    ]
                  )
                );
            }
          }
        }

        /*
         * ------------------------------------------------------
         * MAP DATABASE RECORDS
         * ------------------------------------------------------
         */

        const mapped =
          rows.map(subscription => {
            const product =
              productsById[
              String(
                subscription.product_id
              )
              ];

            const customer =
              profilesById[
              String(
                subscription.user_id
              )
              ];

            return {
              ...mapSubscription({
                subscription,
                product,
                customer,
                currentUser: user
              }),
              customerArchivedAt: subscription.customer_archived_at ?? null
            };
          });

        setSubscriptions(mapped);
      } catch (error) {
        console.error(
          'Subscription fetch exception:',
          error
        );
      }
    }, [
      user?.id,
      user?.role,
      user?.name,
      user?.email,
      user?.phone,
      user?.address
    ]);

  /*
   * ------------------------------------------------------------
   * 5 AM ROSTER DATA
   *
   * No new dashboard tab.
   *
   * This is derived directly from subscriptions.
   * ------------------------------------------------------------
   */

  const fiveAmRoster =
    subscriptions.filter(
      subscription =>
        subscription.status ===
        'Active' &&
        (
          subscription.deliverySlot ===
          DEFAULT_DELIVERY_SLOT ||
          subscription.deliverySlot
            ?.toLowerCase()
            .includes('5:30')
        )
    );

  /*
   * ------------------------------------------------------------
   * DELIVERIES
   * ------------------------------------------------------------
   */

  const fetchDeliveries =
    useCallback(async () => {
      if (!user?.id) return;

      let query =
        supabase
          .from('deliveries')
          .select('*')
          .order(
            'created_at',
            {
              ascending: false
            }
          );

      if (user.role !== 'admin') {
        query =
          query.eq(
            'customer_id',
            user.id
          );
      }

      const {
        data,
        error
      } = await query;

      if (error) {
        console.error(
          'Error fetching deliveries:',
          error
        );

        return;
      }

      setDistributionList(
        (data || []).map(
          delivery => ({
            id: delivery.id,
            subscriptionId: delivery.subscription_id,
            deliverySource: delivery.delivery_source,
            confirmedAt: delivery.confirmed_at,
            subscriptionQuantity: delivery.subscription_quantity,
            rawDate: delivery.date,
            cancellationReason: delivery.cancellation_reason,
            assignedEmployeeId:
              delivery.assigned_employee_id ?? null,
            customerId:
              delivery.customer_id,
            customerName:
              delivery.customer_name,
            address:
              delivery.address,
            phone:
              delivery.phone,
            quantity:
              delivery.quantity,
            product:
              delivery.product,
            deliverySlot:
              delivery.delivery_slot ||
              DEFAULT_DELIVERY_SLOT,
            bottleReturnCount:
              Number(
                delivery.bottle_return_count ||
                0
              ),
            status:
              delivery.status ||
              'Pending',
            date:
              delivery.delivery_date ||
              (delivery.created_at
                ? new Intl.DateTimeFormat('en-CA', {
                  timeZone: 'Asia/Kolkata',
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit'
                }).format(new Date(delivery.created_at))
                : '')
          })
        )
      );
    }, [
      user?.id,
      user?.role
    ]);

  /*
   * ------------------------------------------------------------
   * ORDERS
   * ------------------------------------------------------------
   */

  const fetchOrders =
    useCallback(async () => {
      if (!user?.id) return;

      let query =
        supabase
          .from('orders')
          .select(
            '*, order_items(*)'
          )
          .order(
            'created_at',
            {
              ascending: false
            }
          );

      if (user.role !== 'admin') {
        query =
          query.eq(
            'user_id',
            user.id
          );
      }

      const {
        data,
        error
      } = await query;

      if (error) {
        console.error(
          'Error fetching orders:',
          error
        );

        return;
      }

      setOrders(
        (data || []).map(
          order => ({
            id: order.id,
            userId:
              order.user_id,
            customerName:
              'Customer',
            customerEmail:
              '',
            totalAmount:
              Number(
                order.total_amount ||
                0
              ),
            status:
              order.status ||
              'Pending',
            deliverySlot:
              order.delivery_slot ||
              '',
            paymentMethod:
              order.payment_method ||
              '',
            deliveryAddress:
              order.delivery_address ||
              '',
            phone:
              order.phone ||
              '',
            instructions:
              order.instructions ||
              '',
            createdAt:
              order.created_at,
            date:
              formatDate(
                order.created_at
              ),

            items:
              (
                order.order_items ||
                []
              ).map(item => ({
                id: item.id,
                orderId:
                  item.order_id,
                productId:
                  item.product_id,
                productName:
                  item.product_name,
                quantity:
                  Number(
                    item.quantity ||
                    0
                  ),
                unitPrice:
                  Number(
                    item.unit_price ||
                    0
                  ),
                buyType:
                  item.buy_type ||
                  '',
                frequency:
                  item.frequency ||
                  ''
              }))
          })
        )
      );
    }, [
      user?.id,
      user?.role
    ]);

  /*
   * ------------------------------------------------------------
   * ONE-TIME ORDERS
   * ------------------------------------------------------------
   */

  const fetchOneTimeOrders =
    useCallback(async () => {
      if (
        !user?.id ||
        user.role !== 'admin'
      ) {
        return;
      }

      const {
        data,
        error
      } =
        await supabase
          .from('one_time_orders')
          .select('*')
          .order(
            'created_at',
            {
              ascending: false
            }
          );

      if (error) {
        console.error(
          'Error fetching one-time orders:',
          error
        );

        return;
      }

      const orderPacks = await fetchOrderPacks(
        supabase,
        (data || []).map(order => order.id)
      );

      setOneTimeOrders(
        (data || []).map(
          order => ({
            id: order.id,
            packs: orderPacks[order.id] || [],
            orderNumber: order.order_number || order.id,
            customerName:
              order.customer_name,
            customerEmail:
              order.customer_email,
            customerPhone:
              order.customer_phone,
            address:
              order.address,
            deliverySlot:
              order.delivery_slot,
            assignedEmployeeId:
              order.assigned_employee_id || null,
            instructions:
              order.instructions ||
              '',
            items:
              order.items || [],
            totalAmount:
              Number(
                order.total_amount ||
                0
              ),
            paymentMethod:
              order.payment_method,
            paymentStatus:
              order.payment_status,
            status:
              order.status,
            orderDate:
              order.order_date,
            created_at:
              order.created_at
          })
        )
      );
    }, [
      user?.id,
      user?.role
    ]);

  /*
   * ------------------------------------------------------------
   * EMPLOYEES
   * ------------------------------------------------------------
   */

  const fetchEmployees =
    useCallback(async () => {
      if (
        !user?.id ||
        user.role !== 'admin'
      ) {
        return;
      }

      const {
        data,
        error
      } =
        await supabase
          .from('employees')
          .select('*')
          .order(
            'created_at',
            {
              ascending: false
            }
          );

      if (error) {
        console.error(
          'Error fetching employees:',
          error
        );

        return;
      }

      setEmployees(
        (data || []).map(
          employee => ({
            id: employee.id,
            name:
              employee.name,
            phone:
              employee.phone ||
              '',
            email:
              employee.email ||
              '',
            role:
              employee.role ||
              '',
            category:
              employee.category ||
              'Delivery Agent',
            address:
              employee.address ||
              '',
            joiningDate:
              employee.joining_date ||
              formatDate(
                employee.created_at
              ),
            salary:
              Number(
                employee.salary ||
                0
              ),
            status:
              employee.status ||
              'Active'
          })
        )
      );
    }, [
      user?.id,
      user?.role
    ]);

  /*
   * ------------------------------------------------------------
   * AUDIT LOGS
   * ------------------------------------------------------------
   */

  const fetchAuditLogs =
    useCallback(async () => {
      if (
        !user?.id ||
        user.role !== 'admin'
      ) {
        return;
      }

      const {
        data,
        error
      } =
        await supabase
          .from('audit_logs')
          .select('*')
          .order(
            'timestamp',
            {
              ascending: false
            }
          )
          .limit(50);

      if (error) {
        console.error(
          'Error fetching audit logs:',
          error
        );

        return;
      }

      setDbLogs(
        (data || []).map(
          log => ({
            id: log.id,
            action:
              log.action,
            description:
              log.description,
            timestamp:
              log.timestamp
                ? istDateTime(log.timestamp)
                : ''
          })
        )
      );
    }, [
      user?.id,
      user?.role
    ]);

  /*
   * ------------------------------------------------------------
   * CONTACT QUERIES
   * ------------------------------------------------------------
   */

  const fetchContactQueries =
    useCallback(async () => {
      if (
        !user?.id ||
        user.role !== 'admin'
      ) {
        return;
      }

      const {
        data,
        error
      } =
        await supabase
          .from('contact_queries')
          .select('*')
          .neq(
            'status',
            'Completed'
          )
          .order(
            'created_at',
            {
              ascending: false
            }
          );

      if (error) {
        console.error(
          'Error fetching contact queries:',
          error
        );

        return;
      }

      setContactQueries(
        data || []
      );
    }, [
      user?.id,
      user?.role
    ]);

  /*
   * ------------------------------------------------------------
   * SUPABASE DATA LOAD + REALTIME
   * ------------------------------------------------------------
   */

  useEffect(() => {
    if (
      !isSupabaseConfigured() ||
      !authReady ||
      authLoading ||
      !user?.id
    ) {
      return undefined;
    }

    let mounted = true;

    const channels = [];

    const loadData = async () => {
      await fetchProducts();

      if (!mounted) return;

      if (user.role === 'admin') {
        await Promise.allSettled([
          fetchProfiles(),
          fetchSubscriptions(),
          fetchOrders(),
          fetchDeliveries(),
          fetchAuditLogs(),
          fetchContactQueries(),
          fetchOneTimeOrders(),
          fetchEmployees()
        ]);
      } else {
        await Promise.allSettled([
          fetchSubscriptions(),
          fetchOrders(),
          fetchDeliveries()
        ]);
      }
    };

    loadData();

    /*
     * ----------------------------------------------------------
     * PRODUCTS REALTIME
     * ----------------------------------------------------------
     */

    channels.push(
      supabase
        .channel(
          'srivari-products-realtime'
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'products'
          },
          () => {
            fetchProducts();
            fetchSubscriptions();
          }
        )
        .subscribe()
    );

    /*
     * ----------------------------------------------------------
     * SUBSCRIPTIONS REALTIME
     *
     * This is what keeps Admin 5 AM Roster updated.
     * ----------------------------------------------------------
     */

    channels.push(
      supabase
        .channel(
          'srivari-subscriptions-realtime'
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'subscriptions'
          },
          () => {
            fetchSubscriptions();
          }
        )
        .subscribe()
    );

    /*
     * ----------------------------------------------------------
     * CUSTOMER REALTIME
     * ----------------------------------------------------------
     */

    if (user.role !== 'admin') {
      channels.push(
        supabase
          .channel(
            'srivari-customer-orders'
          )
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'orders',
              filter:
                `user_id=eq.${user.id}`
            },
            () => {
              fetchOrders();
            }
          )
          .subscribe()
      );

      channels.push(
        supabase
          .channel(
            'srivari-customer-deliveries'
          )
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'deliveries',
              filter:
                `customer_id=eq.${user.id}`
            },
            () => {
              fetchDeliveries();
            }
          )
          .subscribe()
      );
    }

    /*
     * ----------------------------------------------------------
     * ADMIN REALTIME
     * ----------------------------------------------------------
     */

    if (user.role === 'admin') {
      const adminTables = [
        [
          'profiles',
          fetchProfiles
        ],
        [
          'orders',
          fetchOrders
        ],
        [
          'deliveries',
          fetchDeliveries
        ],
        [
          'audit_logs',
          fetchAuditLogs
        ],
        [
          'contact_queries',
          fetchContactQueries
        ],
        [
          'one_time_orders',
          fetchOneTimeOrders
        ],
        [
          'employees',
          fetchEmployees
        ]
      ];

      adminTables.forEach(
        ([table, callback]) => {
          channels.push(
            supabase
              .channel(
                `srivari-admin-${table}`
              )
              .on(
                'postgres_changes',
                {
                  event: '*',
                  schema: 'public',
                  table
                },
                callback
              )
              .subscribe()
          );
        }
      );
    }

    return () => {
      mounted = false;

      channels.forEach(
        channel => {
          try {
            supabase.removeChannel(
              channel
            );
          } catch (error) {
            console.error(
              'Realtime channel cleanup error:',
              error
            );
          }
        }
      );
    };
  }, [
    authReady,
    authLoading,
    user?.id,
    user?.role,

    fetchProducts,
    fetchProfiles,
    fetchSubscriptions,
    fetchOrders,
    fetchDeliveries,
    fetchAuditLogs,
    fetchContactQueries,
    fetchOneTimeOrders,
    fetchEmployees
  ]);

  /*
   * ------------------------------------------------------------
   * IDLE LOGOUT
   * ------------------------------------------------------------
   */

  const resetIdleTimer =
    useCallback(() => {
      if (idleTimerRef.current) {
        clearTimeout(
          idleTimerRef.current
        );

        idleTimerRef.current = null;
      }

      if (!user) return;

      // Customers using the installed app stay signed in until they log out.
      // Admin accounts, and customers on the website in a browser, keep the
      // 30 minute automatic logout.
      if (user.role !== 'admin' && isInstalledApp()) return;

      idleTimerRef.current =
        setTimeout(
          async () => {
            try {
              if (
                isSupabaseConfigured()
              ) {
                await supabase.auth.signOut();
              }
            } catch (error) {
              console.error(
                'Automatic logout error:',
                error
              );
            } finally {
              setUser(null);

              localStorage.removeItem(
                'srivari_user'
              );

              showToast(
                'Logged out automatically due to 30 minutes of inactivity.',
                'info'
              );
            }
          },
          IDLE_TIMEOUT_MS
        );
    }, [
      user,
      showToast
    ]);

  useEffect(() => {
    if (!user) {
      if (
        idleTimerRef.current
      ) {
        clearTimeout(
          idleTimerRef.current
        );

        idleTimerRef.current =
          null;
      }

      return undefined;
    }

    const activityEvents = [
      'mousemove',
      'keydown',
      'click',
      'scroll',
      'touchstart',
      'wheel'
    ];

    let throttleTimer = null;

    const handleActivity = () => {
      if (throttleTimer) return;

      throttleTimer =
        setTimeout(() => {
          throttleTimer = null;
          resetIdleTimer();
        }, 500);
    };

    activityEvents.forEach(
      event => {
        window.addEventListener(
          event,
          handleActivity,
          {
            passive: true
          }
        );
      }
    );

    resetIdleTimer();

    return () => {
      if (
        idleTimerRef.current
      ) {
        clearTimeout(
          idleTimerRef.current
        );

        idleTimerRef.current =
          null;
      }

      if (throttleTimer) {
        clearTimeout(
          throttleTimer
        );

        throttleTimer = null;
      }

      activityEvents.forEach(
        event => {
          window.removeEventListener(
            event,
            handleActivity
          );
        }
      );
    };
  }, [
    user,
    resetIdleTimer
  ]);

  /*
   * ------------------------------------------------------------
   * CART
   * ------------------------------------------------------------
   */
  const addToCart = (
    product,
    quantity = 1,
    buyType = 'one-time',
    frequency = 'daily',
    pack = null
  ) => {
    const currentProduct = products.find(
      p => String(p.id) === String(product?.id)
    );

    const requestedQuantity = Number(quantity);

    if (pack) {
      try {
        const calculated = calculatePack(
          String(currentProduct?.id),
          Number(pack.size),
          Number(pack.count),
          Number(currentProduct?.price)
        );

        if (calculated.quantity !== requestedQuantity) {
          throw new Error('Invalid pack quantity');
        }
      } catch (error) {
        showToast(error.message, 'error');
        return false;
      }
    } else if (!Number.isSafeInteger(requestedQuantity)) {
      showToast('Select a valid product pack.', 'error');
      return false;
    }


    if (!currentProduct ||
      currentProduct.inStock === false ||
      Number(currentProduct.availableStock || 0) <= 0) {
      showToast(
        'This product is currently out of stock.',
        'error'
      );
      return false;
    }

    if (!Number.isFinite(requestedQuantity) ||
      requestedQuantity <= 0) {
      showToast('Invalid product quantity.', 'error');
      return false;
    }

    if (buyType === 'subscription' &&
      !currentProduct.subscriptionAvailable) {
      showToast(
        'This product is not available for subscription.',
        'error'
      );
      return false;
    }

    const existingQuantity = cart
      .filter(item =>
        String(item.productId) === String(currentProduct.id)
      )
      .reduce(
        (total, item) => total + Number(item.quantity || 0),
        0
      );

    if (existingQuantity + requestedQuantity >
      Number(currentProduct.availableStock || 0)) {
      showToast(
        'Requested quantity exceeds available stock.',
        'error'
      );
      return false;
    }



    if (pack) {
      const existingPack = cart.find(item =>
        item.id ===
        `${currentProduct.id}-${buyType}-${frequency}-${pack.size}`
      );

      if (
        Number(existingPack?.packCount || 0) +
        Number(pack.count) > 100
      ) {
        showToast('Maximum 100 packs per selection.', 'error');
        return false;
      }
    }

    product = currentProduct;

    if (
      buyType === 'subscription' &&
      !user
    ) {
      showToast(
        'Please log in to start a daily milk subscription.',
        'info'
      );

      navigate('/login');

      return false;
    }

    setCart(prevCart => {
      const cartItemId =
        `${product.id}-${buyType}-${frequency}${pack ? `-${pack.size}` : ""}`;

      const existingIndex =
        prevCart.findIndex(
          item =>
            item.id ===
            cartItemId
        );

      if (
        existingIndex >= 0
      ) {
        const updated = [
          ...prevCart
        ];

        updated[
          existingIndex
        ] = {
          ...updated[
          existingIndex
          ],
          packCount: pack
            ? Number(updated[existingIndex].packCount || 0) + Number(pack.count)
            : null,
          quantity:
            Number(
              updated[
                existingIndex
              ].quantity || 0
            ) + Number(quantity)
        };

        return updated;
      }

      return [
        ...prevCart,
        {
          id: cartItemId,
          productId:
            product.id,
          product,
          quantity:
            Number(quantity),
          buyType,
          frequency,
          packSize: pack?.size ?? null,
          packCount: pack?.count ?? null,
          startDate:
            istDate(),
          bottleType:
            'glass'
        }
      ];
    });

    showToast(
      `Added ${product.name} (${buyType === 'subscription'
        ? 'Subscription'
        : 'One-time'
      }) to cart!`
    );

    return true;
  };

  const removeFromCart =
    cartItemId => {
      setCart(prev =>
        prev.filter(
          item =>
            item.id !==
            cartItemId
        )
      );

      showToast(
        'Item removed from cart',
        'info'
      );
    };

  const updateCartQuantity =
    (cartItemId, delta) => {
      const target = cart.find(item => item.id === cartItemId);

      if (!target) return;

      if (target.packSize != null) {
        const change = Number(delta);
        const size = Number(target.packSize);
        const count = Number(target.packCount) + change;

        if (
          !Number.isSafeInteger(change) ||
          !Number.isSafeInteger(count) ||
          count < 1 || count > 100
        ) {
          showToast('Pack count must be between 1 and 100.', 'info');
          return;
        }

        const currentProduct = products.find(
          p => String(p.id) === String(target.productId)
        );

        let calculated;

        try {
          calculated = calculatePack(
            String(target.productId),
            size,
            count,
            Number(currentProduct?.price ?? target.product?.price)
          );
        } catch (error) {
          showToast(error.message, 'error');
          return;
        }

        const otherQuantity = cart
          .filter(item =>
            item.id !== target.id &&
            String(item.productId) === String(target.productId)
          )
          .reduce(
            (sum, item) => sum + Number(item.quantity || 0),
            0
          );

        if (change > 0 && (
          !currentProduct ||
          currentProduct.inStock === false ||
          otherQuantity + calculated.quantity >
            Number(currentProduct.availableStock || 0)
        )) {
          showToast('Insufficient product stock.', 'error');
          return;
        }

        setCart(prev => prev.map(item =>
          item.id === cartItemId
            ? {
                ...item,
                product: currentProduct || item.product,
                packCount: count,
                quantity: calculated.quantity
              }
            : item
        ));

        return;
      }

      if (Number(delta) > 0) {
        const currentProduct = products.find(
          p => String(p.id) === String(target.productId)
        );

        const totalQuantity = cart
          .filter(item =>
            String(item.productId) === String(target.productId)
          )
          .reduce(
            (total, item) => total + Number(item.quantity || 0),
            0
          );

        if (!currentProduct ||
          currentProduct.inStock === false ||
          totalQuantity + Number(delta) >
          Number(currentProduct.availableStock || 0)) {
          showToast(
            'Insufficient product stock.',
            'error'
          );
          return;
        }
      }

      setCart(prev =>
        prev.map(item => {
          if (
            item.id !==
            cartItemId
          ) {
            return item;
          }

          const newQuantity =
            Number(
              item.quantity || 0
            ) +
            Number(delta);

          return newQuantity >
            0
            ? {
              ...item,
              quantity:
                newQuantity
            }
            : item;
        })
      );
    };

  const clearCart = () => {
    setCart([]);
  };

  const cartTotal =
    cart.reduce((total, item) => {
      const product = products.find(
        p => String(p.id) === String(item.productId)
      ) || item.product;

      if (item.packSize != null) {
        try {
          return total + calculatePack(
            String(item.productId),
            Number(item.packSize),
            Number(item.packCount),
            Number(product?.price)
          ).totalPaise;
        } catch {
          return total + Math.round(
            Number(product?.price || 0) *
            Number(item.quantity || 0) * 100
          );
        }
      }

      return total + Math.round(
        Number(product?.price || 0) *
        Number(item.quantity || 0) * 100
      );
    }, 0) / 100;

  const cartItemCount = cart.reduce(
    (total, item) => total + Number(
      item.packCount ?? item.quantity ?? 0
    ),
    0
  );

  /*
   * ------------------------------------------------------------
   * AUTHENTICATION
   * ------------------------------------------------------------
   */

  const signUpCustomer =
    async ({
      name,
      email,
      phone,
      address,
      password
    }) => {
      if (
        !isSupabaseConfigured()
      ) {
        showToast(
          'Supabase is not configured.',
          'error'
        );

        return false;
      }

      try {
        const normalizedEmail =
          email
            .trim()
            .toLowerCase();

        const {
          data,
          error
        } =
          await supabase.auth.signUp({
            email:
              normalizedEmail,
            password,

            options: {
              emailRedirectTo: 'https://srivarimilkfarms.com/',
              data: {
                name,
                phone:
                  phone || '',
                address:
                  address || '',
                role:
                  'customer'
              }
            }
          });

        if (error) {
          throw error;
        }

        const authUser =
          data?.user;

        if (!authUser) {
          throw new Error(
            'Supabase did not return a user.'
          );
        }

        /*
         * When email confirmation is disabled,
         * create/update profile immediately.
         *
         * When email confirmation is enabled,
         * the profile should normally be created
         * by your database trigger.
         */
        if (data.session) {
          const {
            error:
            profileError
          } =
            await supabase
              .from('profiles')
              .upsert(
                {
                  id:
                    authUser.id,
                  name,
                  email:
                    normalizedEmail,
                  phone:
                    phone || '',
                  address:
                    address || '',
                  role:
                    'customer',
                  wallet_balance:
                    0,
                  status:
                    'Active'
                },
                {
                  onConflict:
                    'id'
                }
              );

          if (
            profileError
          ) {
            throw profileError;
          }
        }

        showToast(
          data.session
            ? 'Signup successful. You are now logged in.'
            : 'Account created. Please verify your email, then log in.',
          'success'
        );

        return true;
      } catch (error) {
        console.error(
          'Supabase signup error:',
          error
        );

        showToast(
          error?.message ||
          'Signup failed.',
          'error'
        );

        return false;
      }
    };

  const login =
    async (
      email,
      password,
      role = 'customer'
    ) => {
      if (
        !email ||
        !password
      ) {
        showToast(
          'Email and password are required.',
          'error'
        );

        return false;
      }

      if (
        !isSupabaseConfigured()
      ) {
        showToast(
          'Supabase is not configured.',
          'error'
        );

        return false;
      }

      try {
        const normalizedEmail =
          email
            .trim()
            .toLowerCase();

        const {
          data,
          error
        } =
          await supabase.auth.signInWithPassword(
            {
              email:
                normalizedEmail,
              password
            }
          );

        if (error) {
          throw error;
        }

        if (!data?.user) {
          throw new Error(
            'Login succeeded but no Supabase user was returned.'
          );
        }

        const {
          data:
          profile,
          error:
          profileError
        } =
          await supabase
            .from('profiles')
            .select('*')
            .eq(
              'id',
              data.user.id
            )
            .maybeSingle();

        if (profileError) {
          throw profileError;
        }

        if (
          !profile ||
          ['Deleted', 'Inactive'].includes(
            profile.status
          )
        ) {
          await supabase.auth.signOut();

          throw new Error(
            'Account is not active.'
          );
        }

        const userRole =
          profile.role ||
          data.user
            .user_metadata
            ?.role ||
          'customer';

        if (
          (role === 'admin' && profile.role !== 'admin') ||
          (role === 'customer' && userRole !== 'customer')
        ) {
          await supabase.auth.signOut();

          showToast(
            role === 'admin'
              ? 'Access denied: this account does not have Admin privileges.'
              : 'Access denied: customer account required.',
            'error'
          );

          return false;
        }

        const loggedInUser = {
          id:
            profile.id ||
            data.user.id,

          name:
            profile.name ||
            data.user
              .user_metadata
              ?.name ||
            data.user.email,

          email:
            profile.email ||
            data.user.email,

          phone:
            profile.phone ||
            '',

          address:
            profile.address ||
            '',

          role:
            userRole,

          walletBalance:
            Number(
              profile.wallet_balance ??
              (
                userRole ===
                  'admin'
                  ? 50000
                  : 1000
              )
            ),

          status:
            profile.status ||
            'Active'
        };

        setUser(
          loggedInUser
        );

        await logAction(
          'USER_LOGIN',
          `Logged in user: ${loggedInUser.name} (${loggedInUser.role})`
        );

        showToast(
          `Welcome back, ${loggedInUser.name}!`
        );

        return true;
      } catch (error) {
        console.error(
          'Supabase authentication error:',
          error
        );

        showToast(
          error?.message ||
          'Invalid credentials.',
          'error'
        );

        return false;
      }
    };

  const logout =
    async () => {
      try {
        if (
          isSupabaseConfigured()
        ) {
          await supabase.auth.signOut();
        }
      } catch (error) {
        console.error(
          'Supabase logout error:',
          error
        );
      }

      setUser(null);

      setSubscriptions([]);
      setOrders([]);
      setDistributionList([]);

      localStorage.removeItem(
        'srivari_user'
      );

      showToast(
        'Logged out successfully',
        'info'
      );
    };

  /*
   * ------------------------------------------------------------
   * CREATE SUBSCRIPTION
   * ------------------------------------------------------------
   */

  const createSubscription =
    async ({
      item,
      deliverySlot
    }) => {
      if (!user?.id) {
        showToast(
          'Please log in to start a milk subscription.',
          'error'
        );

        return null;
      }

      if (
        !isSupabaseConfigured()
      ) {
        showToast(
          'Supabase is not configured.',
          'error'
        );

        return null;
      }

      try {
        const productId =
          String(
            item?.productId ||
            item?.product_id ||
            item?.product?.id ||
            ''
          );

        const quantity =
          Number(
            item?.quantity || 1
          );

        if (
          !productId ||
          (
            !Number.isFinite(quantity) ||
            quantity > 1000 ||
            Math.abs(
              quantity * 1000 -
              Math.round(quantity * 1000)
            ) > 0.000001
          ) ||
          quantity <= 0
        ) {
          throw new Error(
            'Invalid subscription product or quantity.'
          );
        }

        /*
         * ALWAYS get product price from Supabase.
         */
        const {
          data: product,
          error:
          productError
        } =
          await supabase
            .from('products')
            .select(
              'id,name,unit,price,subscription_available,in_stock,stock_count'
            )
            .eq(
              'id',
              productId
            )
            .single();

        if (
          productError ||
          !product
        ) {
          throw (
            productError ||
            new Error(
              'Subscription product was not found.'
            )
          );
        }

        if (
          product.subscription_available ===
          false
        ) {
          throw new Error(
            `${product.name} is not available for subscription.`
          );
        }

        if (
          product.in_stock ===
          false ||
          Number(
            product.stock_count ||
            0
          ) < quantity
        ) {
          throw new Error(
            `${product.name} does not have enough stock.`
          );
        }

        /*
         * IMPORTANT:
         * Store "daily" in the database because
         * subscriptions.frequency has default "daily".
         */

        const frequency = item?.frequency;
        if (!['daily', 'alternate'].includes(frequency)) throw new Error('Choose daily or alternate-day delivery.');
        /*
         * Subscription billing plan is mandatory.
         * Never silently default to prepaid or postpaid.
         */
        const billingType = item?.billingType;
        const planDays = Number(item?.planDays);

        if (!['prepaid', 'postpaid'].includes(billingType)) {
          throw new Error(
            'Please select Prepaid or Postpaid.'
          );
        }


        if (![7, 15, 30, 60, 180, 365].includes(planDays)) throw new Error('Select a valid subscription duration.');

        const {
          data: createdSubscription,
          error: subscriptionError
        } = await supabase.rpc(
          'create_customer_subscription_with_consent',
          {
            p_product_id: productId,
            p_quantity: quantity,
            p_frequency: frequency,
            p_delivery_slot:
              deliverySlot || DEFAULT_DELIVERY_SLOT,
            p_start_date: item?.startDate || null,
            p_billing_type: billingType,
            p_plan_days: planDays,
            p_whatsapp_consent: item?.whatsappConsent === true
          }
        );

        if (subscriptionError) {
          console.error(
            'Supabase subscription RPC error:',
            subscriptionError
          );

          throw subscriptionError;
        }

        // Keep the customer's pack choice. The quantity is already saved.
        if (item?.packSize != null && createdSubscription?.id) {
          const { error: packError } = await supabase.rpc('smf_set_subscription_pack', {
            p_subscription_id: createdSubscription.id,
            p_pack_size: Number(item.packSize),
            p_pack_count: Number(item.packCount)
          });
          if (packError) console.warn('Subscription pack choice not saved', packError.code);
        }

        // The RPC has committed. Notification failure must never fail checkout.
        if (item?.whatsappConsent === true && createdSubscription?.id) {
          void (async () => {
            try {
              const { data } = await supabase.auth.getSession();
              const token = data?.session?.access_token;
              if (!token) return;
              const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/whatsapp/subscription-notify`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ subscription_id: createdSubscription.id }),
                signal: AbortSignal.timeout(8000)
              });
              if (!response.ok) console.warn('WhatsApp wake unavailable; scheduled fallback retained');
            } catch {
              console.warn('WhatsApp wake unavailable; scheduled fallback retained');
            }
          })();
        }

        /*
         * Immediately refresh the real Supabase
         * subscription list.
         *
         * This makes the new subscription available
         * to the customer dashboard AND admin dashboard.
         */
        // The subscription row is already committed at this point. Refreshing
        // dashboards or writing the audit log must not turn a successful RPC
        // into a false creation failure (which could strand checkout recovery).
        try {
          await fetchSubscriptions();
        } catch (refreshError) {
          console.warn('Subscription created; dashboard refresh will retry:', refreshError);
        }

        try {
          await logAction(
            'SUBSCRIPTION_CREATED',
            `Subscription created for ${product.name}: ${quantity} ${product.unit || 'Liter'} / ${frequency}`
          );
        } catch (auditError) {
          console.warn('Subscription created; audit log write failed:', auditError);
        }

        showToast(
          billingType === 'prepaid'
            ? 'Subscription created. Complete verified online payment to activate it automatically.'
            : 'Subscription request submitted. Admin approval is required before deliveries begin.',
          'success'
        );

        return createdSubscription;
      } catch (error) {
        console.error(
          'Supabase subscription creation failed:',
          error
        );

        showToast(
          error?.message ||
          'Unable to create the milk subscription.',
          'error'
        );

        return null;
      }
    };

  /*
   * ------------------------------------------------------------
   * PAUSE / RESUME SUBSCRIPTION
   * ------------------------------------------------------------
   */

  const toggleSubscriptionPause =
    async subId => {
      if (!user?.id) {
        return;
      }

      const current =
        subscriptions.find(
          sub =>
            sub.id ===
            subId
        );

      if (!current) {
        return;
      }

      /*
       * Customers can only change their own
       * subscriptions.
       */
      const {
        data,
        error
      } = await supabase.rpc(
        'toggle_customer_subscription_pause',
        {
          p_subscription_id: subId
        }
      );

      if (error) {
        console.error(
          'Subscription status update failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return;
      }

      setSubscriptions(
        prev =>
          prev.map(sub =>
            sub.id ===
              subId
              ? {
                ...sub,
                status:
                  data.status
              }
              : sub
          )
      );

      await logAction(
        'SUBSCRIPTION_STATUS_CHANGED',
        `Subscription ${subId} changed to ${data.status}`
      );

      showToast(
        data.status ===
          'Active'
          ? 'Subscription resumed'
          : 'Subscription paused'
      );
      return true;
    };

  /*
   * ------------------------------------------------------------
   * CANCEL CUSTOMER SUBSCRIPTION
   * ------------------------------------------------------------
   */

  const cancelSubscription = async subId => {
    if (!user?.id || !subId) return false;

    const current = subscriptions.find(
      sub =>
        sub.id === subId &&
        String(sub.userId) === String(user.id)
    );

    if (!current || !['Active', 'Paused'].includes(current.status)) {
      showToast('This subscription cannot be cancelled.', 'error');
      return false;
    }

    const { data, error } = await supabase.rpc(
      'cancel_customer_subscription',
      { p_subscription_id: subId }
    );

    if (error) {
      console.error('Subscription cancellation failed:', error);
      showToast(error.message, 'error');
      return false;
    }

    if (!data || data.status !== 'Cancelled') {
      showToast('Cancellation could not be confirmed.', 'error');
      return false;
    }

    setSubscriptions(prev =>
      prev.map(sub =>
        sub.id === subId
          ? { ...sub, status: 'Cancelled' }
          : sub
      )
    );

    try {
      await logAction(
        'SUBSCRIPTION_CANCELLED',
        `Subscription ${subId} cancelled by customer`
      );
    } catch (logError) {
      console.error('Cancellation audit logging failed:', logError);
    }

    showToast('Subscription cancelled successfully.');
    return true;
  };

  /*
   * ------------------------------------------------------------
   * DELETE CANCELLED CUSTOMER SUBSCRIPTION
   * ------------------------------------------------------------
   */

  const deleteSubscription = async subId => {
    if (!user?.id || !subId) return false;

    const current = subscriptions.find(
      sub =>
        sub.id === subId &&
        String(sub.userId) === String(user.id)
    );

    if (!current || current.status !== 'Cancelled') {
      showToast('Only your cancelled subscriptions can be deleted.', 'error');
      return false;
    }

    const { data, error } = await supabase.rpc(
      'delete_customer_subscription',
      { p_subscription_id: subId }
    );

    if (error) {
      console.error('Subscription deletion failed:', error);
      showToast(error.message, 'error');
      return false;
    }

    if (data !== true) {
      showToast('Subscription deletion could not be confirmed.', 'error');
      return false;
    }

    setSubscriptions(prev =>
      prev.filter(sub => sub.id !== subId)
    );

    try {
      await logAction(
        'SUBSCRIPTION_DELETED',
        `Cancelled subscription ${subId} deleted by customer`
      );
    } catch (logError) {
      console.error('Subscription deletion audit logging failed:', logError);
    }

    showToast('Cancelled subscription removed from your dashboard.');
    return true;
  };

  /*
   * ------------------------------------------------------------
   * UPDATE SUBSCRIPTION QUANTITY
   * ------------------------------------------------------------
   */

  const updateSubscriptionQty =
    async (
      subId,
      newQty
    ) => {
      const quantity =
        Number(newQty);

      if (
        !user?.id ||
        !Number.isFinite(quantity) ||
        Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 1e-7 ||
        quantity > 1000 ||
        quantity <= 0
      ) {
        showToast(
          'Invalid subscription quantity.',
          'error'
        );

        return;
      }

      const current =
        subscriptions.find(
          sub =>
            sub.id ===
            subId
        );

      if (!current) {
        return;
      }

      const product =
        products.find(
          p =>
            p.id ===
            current.productId
        );

      if (
        product &&
        Number(
          product.stockCount ||
          0
        ) < quantity
      ) {
        showToast(
          'Requested quantity is not available in stock.',
          'error'
        );

        return;
      }

      const pricePerDay =
        product
          ? Number(
            product.price ||
            0
          ) * quantity
          : Number(
            current.pricePerDay ||
            0
          );

      const {
        data,
        error
      } = await supabase.rpc(
        'update_customer_subscription_quantity',
        {
          p_subscription_id: subId,
          p_quantity: quantity
        }
      );

      if (error) {
        console.error(
          'Subscription quantity update failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return;
      }

      setSubscriptions(
        prev =>
          prev.map(sub =>
            sub.id ===
              subId
              ? {
                ...sub,
                quantity:
                  data.quantity,
                pricePerDay:
                  Number(
                    data.price_per_day ||
                    0
                  )
              }
              : sub
          )
      );

      await logAction(
        'SUBSCRIPTION_UPDATED',
        `Subscription ${subId} quantity changed to ${quantity}`
      );

      showToast(
        `Subscription updated to ${quantity} ${product?.unit ||
        'Liter'
        } / day`
      );
    };

  /*
   * ------------------------------------------------------------
   * ONE-TIME ORDER
   * ------------------------------------------------------------
   */

  const placeOneTimeOrder = async details => {
    if (!cart.length) {
      showToast('Your cart is empty.', 'error');
      return null;
    }

    if (cart.some(item => item.buyType === 'subscription')) {
      showToast('Please checkout subscription and one-time items separately.', 'error');
      return null;
    }

    try {
      const payload = {
        p_customer_name: String(details?.customerName || user?.name || '').trim(),
        p_customer_email: String(details?.customerEmail || user?.email || '').trim().toLowerCase(),
        p_customer_phone: String(details?.customerPhone || user?.phone || '').trim(),
        p_address: String(details?.address || user?.address || '').trim(),
        p_items: cart.map(item => ({
          product_id: String(item.productId || item.product_id || item.product?.id || ''),
          quantity: Number(item.quantity || 1)
        })),
        p_delivery_slot: details?.deliverySlot || DEFAULT_DELIVERY_SLOT,
        p_instructions: String(details?.instructions || '').trim() || null,
        p_payment_method: details?.paymentMethod || 'UPI Instant Pay'
      };

      const fingerprint = JSON.stringify(payload);
      if (legacyCheckoutAttemptRef.current?.fingerprint !== fingerprint) {
        legacyCheckoutAttemptRef.current = {
          fingerprint,
          key: crypto.randomUUID()
        };
      }

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw new Error('Unable to verify your session. Please retry.');
      const token = sessionData?.session?.access_token;
      if (user && !token) throw new Error('Your session has expired. Please sign in again.');

      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      let response;
      try {
        response = await fetch(`${API_BASE_URL}/checkout`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            ...payload,
            p_idempotency_key: legacyCheckoutAttemptRef.current.key
          })
        });
      } catch {
        throw new Error('Checkout connection failed. Your order may have been placed. Please check your orders before trying again.');
      }

      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) {
        throw new Error(result?.error || 'Unable to place order. Please retry.');
      }

      const rawOrder = Array.isArray(result.order) ? result.order[0] : result.order;
      if (!rawOrder) throw new Error('Checkout returned no order. Please retry.');
      const createdOrder = typeof rawOrder === 'string' ? { id: rawOrder } : rawOrder;

      legacyCheckoutAttemptRef.current = null;
      clearCart();
      setCheckoutOpen(false);
      if (user?.id) await fetchOrders().catch(error => console.error('Order refresh failed:', error));
      await logAction('ONE_TIME_ORDER_PLACED', `One-time order ${createdOrder.id || 'created'} placed`)
        .catch(error => console.error('Order audit log failed:', error));
      showToast('Order confirmed successfully!', 'success');
      return createdOrder;
    } catch (error) {
      console.error('One-time order creation failed:', error);
      showToast(error?.message || 'Unable to place your order.', 'error');
      return null;
    }
  };

  /*
   * ------------------------------------------------------------
   * PLACE ORDER
   * ------------------------------------------------------------
   */

  const placeOrder =
    async paymentDetails => {
      const hasSubscriptions =
        cart.some(
          item =>
            item.buyType ===
            'subscription'
        );

      const hasOneTime =
        cart.some(
          item =>
            item.buyType !==
            'subscription'
        );

      if (
        hasSubscriptions &&
        hasOneTime
      ) {
        showToast(
          'Please checkout subscription and one-time items separately.',
          'error'
        );

        return false;
      }

      if (
        hasSubscriptions
      ) {
        if (!user) {
          showToast(
            'Please log in to start a subscription.',
            'error'
          );

          return false;
        }

        const created = [];

        for (
          const item of cart
        ) {
          const subscription =
            await createSubscription({
              item,
              deliverySlot:
                paymentDetails?.deliverySlot
            });

          if (
            !subscription
          ) {
            return false;
          }

          created.push(
            subscription
          );
        }

        clearCart();

        setCheckoutOpen(
          false
        );

        await fetchSubscriptions();

        showToast(
          'Subscription request submitted. Awaiting payment (if prepaid) and admin approval.',
          'success'
        );

        return created;
      }

      return placeOneTimeOrder(
        paymentDetails || {}
      );
    };

  /*
   * ------------------------------------------------------------
   * PRODUCT OPERATIONS
   * ------------------------------------------------------------
   */

  const adjustProductInventory = async (
    productId,
    newStock,
    reason
  ) => {
    try {
      const quantity = Number(newStock);

      if ((
        !Number.isFinite(quantity) ||
        !Number.isSafeInteger(
          Math.round(quantity * 1000)
        ) ||
        Math.abs(
          quantity * 1000 -
          Math.round(quantity * 1000)
        ) > 0.000001
      ) || quantity < 0) {
        showToast('Enter a valid non-negative stock quantity.', 'error');
        return false;
      }

      if (!reason || !reason.trim()) {
        showToast('A reason for the stock adjustment is required.', 'error');
        return false;
      }

      const reference =
        `ADJ-${Date.now()}-${crypto.randomUUID()}`;

      const { error } = await supabase.rpc('adjust_inventory', {
        p_product_id: productId,
        p_new_stock: quantity,
        p_reference: reference,
        p_notes: reason.trim()
      });

      if (error) throw error;

      await fetchProducts();
      showToast('Inventory adjusted successfully!');
      return true;
    } catch (error) {
      console.error('Inventory adjustment failed:', error);
      showToast(error.message || 'Inventory adjustment failed.', 'error');
      return false;
    }
  };

  const updateProductStockOrPrice =
    async (
      productId,
      updates
    ) => {
      const dbUpdates = {};

      if (
        updates.price !==
        undefined
      ) {
        dbUpdates.price =
          Number(
            updates.price
          );
      }

      if (
        updates.inStock !==
        undefined
      ) {
        dbUpdates.in_stock =
          updates.inStock;
      }

      if (
        updates.nutritionalInfo !==
        undefined
      ) {
        dbUpdates.nutritional_info =
          updates.nutritionalInfo;
      }

      if (
        updates.labParameters !==
        undefined
      ) {
        dbUpdates.lab_parameters =
          updates.labParameters;
      }

      if (
        updates.name !==
        undefined
      ) {
        dbUpdates.name =
          updates.name;
      }

      if (
        updates.category !==
        undefined
      ) {
        dbUpdates.category =
          updates.category;
      }

      if (
        updates.description !==
        undefined
      ) {
        dbUpdates.description =
          updates.description;
      }

      if (
        updates.image !==
        undefined
      ) {
        dbUpdates.image =
          updates.image;
      }

      // Returns the changed row, so "updated" is shown only when something was saved.
      const {
        data: savedRows,
        error: updateError
      } =
        await supabase
          .from('products')
          .update(
            dbUpdates
          )
          .eq(
            'id',
            productId
          )
          .select('id');

      const error =
        updateError ||
        (savedRows?.length
          ? null
          : new Error('The product was not updated. Please sign in again and retry.'));

      if (error) {
        console.error(
          'Product update failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return false;
      }

      await fetchProducts();

      await logAction(
        'PRODUCT_UPDATED',
        `Updated product ID: ${productId}`
      );

      showToast(
        'Product updated successfully!'
      );

      return true;
    };

  const addProduct = async newProdData => {
    const initialStock = Number(newProdData.initialStock);

    if (
      (
        !Number.isFinite(initialStock) ||
        !Number.isSafeInteger(
          Math.round(initialStock * 1000)
        ) ||
        Math.abs(
          initialStock * 1000 -
          Math.round(initialStock * 1000)
        ) > 0.000001
      ) ||
      initialStock < 0 ||
      initialStock > 2147483647
    ) {
      showToast('Invalid initial stock quantity.', 'error');
      return false;
    }

    const { error } = await supabase.rpc(
      'smf_create_product',
      {
        p_name: newProdData.name,
        p_category: newProdData.category,
        p_price: Number(newProdData.price || 0),
        p_image: newProdData.image || '',
        p_description: newProdData.description || '',
        p_nutritional_info: newProdData.nutritionalInfo || {},
        p_initial_stock: initialStock,
        p_base_unit: newProdData.baseUnit,
        p_pack_sizes: newProdData.packSizes,
        p_approval_required: newProdData.approvalRequired,
        p_subscription_available: newProdData.subscriptionAvailable
      }
    );

    if (error) {
      console.error('Product creation failed:', error);
      showToast(error.message, 'error');
      return false;
    }

    await fetchProducts();

    await logAction(
      'PRODUCT_ADDED',
      `Added product: ${newProdData.name}, initial stock: ${initialStock}`
    );

    showToast(
      `Added ${newProdData.name} with ${initialStock} stock units!`
    );

    return true;
  };

  const deleteProduct =
    async productId => {
      const {
        error
      } =
        await supabase
          .from('products')
          .delete()
          .eq(
            'id',
            productId
          );

      if (error) {
        console.error(
          'Product delete failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return false;
      }

      setProducts(
        prev =>
          prev.filter(
            product =>
              product.id !==
              productId
          )
      );

      await logAction(
        'PRODUCT_DELETED',
        `Deleted product ID: ${productId}`
      );

      showToast(
        'Product deleted.',
        'info'
      );

      return true;
    };

  /*
   * ------------------------------------------------------------
   * USER OPERATIONS
   * ------------------------------------------------------------
   */

  const addDbUser =
    async userData => {
      const targetId =
        userData.id ||
        generateUuid();

      const {
        error
      } =
        await supabase
          .from('profiles')
          .upsert(
            {
              id: targetId,
              name:
                userData.name,
              email:
                userData.email
                  ?.trim()
                  .toLowerCase(),
              phone:
                userData.phone ||
                '',
              role:
                userData.role ||
                'customer',
              address:
                userData.address ||
                '',
              wallet_balance:
                Number(
                  userData.walletBalance ||
                  0
                ),
              status:
                'Active'
            },
            {
              onConflict:
                'id'
            }
          );

      if (error) {
        console.error(
          'User insert failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return null;
      }

      await fetchProfiles();

      await logAction(
        'USER_CREATED',
        `Created user: ${userData.name}`
      );

      showToast(
        `Created ${userData.name}`
      );

      return {
        id: targetId,
        ...userData
      };
    };

  const updateDbUser =
    async (
      userId,
      updates
    ) => {
      const dbUpdates = {};

      if (
        updates.name !==
        undefined
      )
        dbUpdates.name =
          updates.name;

      if (
        updates.email !==
        undefined
      )
        dbUpdates.email =
          updates.email;

      if (
        updates.phone !==
        undefined
      )
        dbUpdates.phone =
          updates.phone;

      if (
        updates.role !==
        undefined
      )
        dbUpdates.role =
          updates.role;

      if (
        updates.address !==
        undefined
      )
        dbUpdates.address =
          updates.address;

      if (
        updates.walletBalance !==
        undefined
      )
        dbUpdates.wallet_balance =
          Number(
            updates.walletBalance
          );

      if (
        updates.status !==
        undefined
      )
        dbUpdates.status =
          updates.status;

      const {
        error
      } =
        await supabase
          .from('profiles')
          .update(
            dbUpdates
          )
          .eq(
            'id',
            userId
          );

      if (error) {
        console.error(
          'User update failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return false;
      }

      await fetchProfiles();

      if (
        user?.id ===
        userId
      ) {
        setUser(
          prev => ({
            ...prev,
            ...updates
          })
        );
      }

      await logAction(
        'USER_UPDATED',
        `Updated user ID: ${userId}`
      );

      return true;
    };

  const deleteDbUser =
    async userId => {
      const {
        error
      } =
        await supabase
          .from('profiles')
          .update({
            status:
              'Deleted'
          })
          .eq(
            'id',
            userId
          );

      if (error) {
        console.error(
          'User delete failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return false;
      }

      await fetchProfiles();

      await logAction(
        'USER_DELETED',
        `Deleted user ID: ${userId}`
      );

      showToast(
        'User account removed.',
        'info'
      );

      return true;
    };

  /*
   * ------------------------------------------------------------
   * DELIVERY
   * ------------------------------------------------------------
   */

  const updateDistributionStatus =
    async (
      distId,
      newStatus,
      cancellationReason = ''
    ) => {
      if (typeof distId !== 'string' || !distId.trim()) {
        showToast('Invalid delivery ID.', 'error');
        return false;
      }

      if (user?.role !== 'admin') {
        showToast('Administrator access required.', 'error');
        return false;
      }

      const allowedStatuses = ['Pending', 'In Transit', 'Delivered', 'Cancelled'];
      const reason = cancellationReason.trim();

      if (!allowedStatuses.includes(newStatus)) {
        showToast('Invalid delivery status.', 'error');
        return false;
      }

      if (newStatus === 'Cancelled' && !reason) {
        showToast('Cancellation reason is required.', 'error');
        return false;
      }

      const changes = {
        status: newStatus,
        cancellation_reason: newStatus === 'Cancelled' ? reason : null
      };

      const {
        data,
        error
      } =
        await supabase
          .from('deliveries')
          .update(changes)
          .eq(
            'id',
            distId
          )
          .select('id, status')
          .single();

      if (error) {
        console.error(
          'Delivery update failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return false;
      }

      if (
        !data ||
        data.id !== distId ||
        data.status !== newStatus
      ) {
        showToast(
          'Delivery status update could not be verified.',
          'error'
        );
        return false;
      }

      setDistributionList(
        prev =>
          prev.map(
            delivery =>
              delivery.id ===
                distId
                ? {
                  ...delivery,
                  status:
                    newStatus,
                  cancellationReason: changes.cancellation_reason
                }
                : delivery
          )
      );

      await logAction(
        'DELIVERY_STATUS_CHANGED',
        `Updated delivery ${distId} to ${newStatus}`
      );

      showToast(
        `Delivery status updated to ${newStatus}`
      );

      return true;
    };

  const updateDeliveryAgent = async (deliveryId, employeeId) => {
    if (typeof deliveryId !== 'string' || !deliveryId.trim()) {
      showToast('Invalid delivery ID.', 'error');
      return false;
    }

    if (user?.role !== 'admin') {
      showToast('Administrator access required.', 'error');
      return false;
    }

    const selectedEmployeeId = employeeId || null;

    if (selectedEmployeeId !== null) {
      const employee = (employees || []).find(
        item => item.id === selectedEmployeeId
      );

      if (
        !employee ||
        employee.category !== 'Delivery Agent' ||
        employee.status !== 'Active'
      ) {
        showToast('Select an active delivery agent.', 'error');
        return false;
      }
    }

    // Saved through an admin-only database function; a direct table update is refused in production.
    const { data, error } = await supabase.rpc('smf_admin_set_delivery_agent', {
      p_delivery_id: deliveryId,
      p_employee_id: selectedEmployeeId
    });

    if (error) {
      console.error('Delivery agent assignment failed:', error);
      showToast(error.message, 'error');
      return false;
    }

    if (
      !data ||
      data.id !== deliveryId ||
      data.assigned_employee_id !== selectedEmployeeId
    ) {
      showToast(
        'Delivery assignment could not be verified.',
        'error'
      );
      return false;
    }

    setDistributionList(prev =>
      prev.map(delivery =>
        delivery.id === data.id
          ? { ...delivery, assignedEmployeeId: data.assigned_employee_id }
          : delivery
      )
    );

    await logAction(
      'DELIVERY_AGENT_CHANGED',
      `Delivery ${deliveryId}: assigned employee ${data.assigned_employee_id || 'None'}`
    );

    showToast(
      data.assigned_employee_id
        ? 'Delivery agent assigned successfully.'
        : 'Delivery agent assignment cleared.'
    );

    return true;
  };

  /*
   * ------------------------------------------------------------
   * ONE-TIME ORDER ADMIN OPERATIONS
   * ------------------------------------------------------------
   */

  const updateOneTimeOrderStatus = async (orderId, newStatus) => {
    let error = null;

    if (newStatus === 'Delivered') {
      const result = await supabase.rpc(
        'complete_one_time_order',
        { p_order_id: orderId }
      );
      error = result.error;
    } else if (newStatus === 'Cancelled') {
      try {
        const { data: order, error: orderError } = await supabase
          .from('one_time_orders')
          .select('id, payment_method, payment_status, status')
          .eq('id', orderId)
          .single();

        if (orderError || !order) {
          throw new Error(
            orderError?.message || 'Order not found.'
          );
        }

        if (order.status === 'Delivered') {
          throw new Error(
            'Delivered orders cannot be cancelled.'
          );
        }

        if (order.status === 'Cancelled') {
          throw new Error(
            'Order is already cancelled.'
          );
        }

        if (order.payment_method === 'Cash on Delivery') {
          const result = await supabase.rpc(
            'cancel_one_time_order',
            { p_order_id: orderId }
          );

          if (result.error) {
            throw result.error;
          }

        } else if (order.payment_method === 'Razorpay') {

          if (order.payment_status === 'Paid') {
            throw new Error(
              'Use the item-removal refund workflow for paid Razorpay orders.'
            );
          }

          const {
            data,
            error: sessionError
          } = await supabase.auth.getSession();

          const token = data?.session?.access_token;

          if (sessionError || !token) {
            throw new Error('Please sign in again.');
          }

          const response = await fetch(
            `${API_BASE_URL.replace(/\/$/, '')}/payments/one-time/status`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
              },
              body: JSON.stringify({
                action: 'admin_cancel',
                order_id: orderId
              })
            }
          );

          const result = await response.json().catch(() => null);

          if (!response.ok || result?.cancelled !== true) {
            throw new Error(
              result?.error ||
              'Cancellation could not be verified.'
            );
          }

        } else {
          throw new Error(
            'Unsupported payment method. Cancellation blocked.'
          );
        }

      } catch (cancelError) {
        error = cancelError;
      }
    } else if (
      ['Confirmed', 'Processing', 'In Transit'].includes(newStatus)
    ) {
      const result = await supabase.rpc(
        'update_one_time_order_progress',
        {
          p_order_id: orderId,
          p_new_status: newStatus
        }
      );
      error = result.error;
    } else {
      showToast('Invalid order status.', 'error');
      return false;
    }

    if (error) {
      console.error('One-time order status update failed:', error);
      showToast(error.message, 'error');
      return false;
    }

    await Promise.all([
      fetchOneTimeOrders(),
      fetchProducts()
    ]);

    showToast(
      `Order ${orderId} marked as ${newStatus}.`
    );

    return true;
  };

  const updateOneTimePaymentStatus =
    async (
      orderId,
      paymentStatus
    ) => {
      const {
        error
      } =
        await supabase
          .from('one_time_orders')
          .update({
            payment_status:
              paymentStatus
          })
          .eq(
            'id',
            orderId
          );

      if (error) {
        console.error(
          'Payment status update failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return false;
      }

      await fetchOneTimeOrders();

      return true;
    };

  /*
   * ------------------------------------------------------------
   * CONTACT QUERIES
   * ------------------------------------------------------------
   */

  const submitContactQuery =
    async ({
      name,
      email,
      phone,
      subject,
      message
    }) => {
      const {
        error
      } =
        await supabase
          .from('contact_queries')
          .insert({
            name,
            email,
            phone:
              phone || '',
            subject:
              subject ||
              'Milk Subscription Inquiry',
            message,
            status:
              'Pending'
          });

      if (error) {
        console.error(
          'Contact query insert failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return false;
      }

      await fetchContactQueries();

      showToast(
        'Message sent successfully!'
      );

      return true;
    };

  const updateContactQueryStatus =
    async (
      queryId,
      newStatus
    ) => {
      const {
        error
      } =
        await supabase
          .from('contact_queries')
          .update({
            status:
              newStatus
          })
          .eq(
            'id',
            queryId
          );

      if (error) {
        console.error(
          'Contact query update failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return false;
      }

      await fetchContactQueries();

      return true;
    };

  const deleteContactQuery =
    async queryId => {
      const {
        error
      } =
        await supabase
          .from('contact_queries')
          .delete()
          .eq(
            'id',
            queryId
          );

      if (error) {
        console.error(
          'Contact query delete failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return false;
      }

      await fetchContactQueries();

      return true;
    };

  /*
   * ------------------------------------------------------------
   * EMPLOYEES
   * ------------------------------------------------------------
   */

  const addEmployee =
    async empData => {
      if (
        typeof empData.name !== 'string' ||
        !empData.name.trim() ||
        typeof empData.role !== 'string' ||
        !empData.role.trim()
      ) {
        showToast('Employee name and role are required', 'error');
        return false;
      }

      if (
        empData.salary === '' ||
        empData.salary === null ||
        empData.salary === undefined ||
        !Number.isFinite(Number(empData.salary)) ||
        Number(empData.salary) < 0
      ) {
        showToast('Enter a valid monthly salary', 'error');
        return false;
      }

      const employee = {
        id:
          empData.id ||
          generateUuid(),

        name:
          empData.name,

        phone:
          empData.phone ||
          '',

        email:
          empData.email ||
          '',

        role:
          empData.role.trim(),

        category:
          empData.category ||
          'Delivery Agent',

        address:
          empData.address ||
          '',

        joining_date:
          empData.joiningDate ||
          istDate(),

        salary:
          Number(empData.salary),

        status:
          empData.status ||
          'Active'
      };

      const {
        data,
        error
      } =
        await supabase
          .from('employees')
          .insert(employee)
          .select('id')
          .single();

      if (error) {
        console.error(
          'Employee insert failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return false;
      }

      if (!data || data.id !== employee.id) {
        showToast(
          'Employee creation could not be verified',
          'error'
        );
        return false;
      }

      await fetchEmployees();

      await logAction(
        'EMPLOYEE_ADDED',
        `Added employee: ${empData.name}`
      );

      return true;
    };

  const updateEmployee =
    async (
      empId,
      updates
    ) => {
      if (
        typeof empId !== 'string' ||
        !empId.trim() ||
        !updates ||
        typeof updates !== 'object'
      ) {
        showToast('Invalid employee update request', 'error');
        return false;
      }

      if (
        updates.name !== undefined &&
        (
          typeof updates.name !== 'string' ||
          !updates.name.trim()
        )
      ) {
        showToast('Employee name is required', 'error');
        return false;
      }

      if (
        updates.role !== undefined &&
        (
          typeof updates.role !== 'string' ||
          !updates.role.trim()
        )
      ) {
        showToast('Employee role is required', 'error');
        return false;
      }

      if (
        updates.salary !== undefined &&
        (
          updates.salary === '' ||
          updates.salary === null ||
          !Number.isFinite(Number(updates.salary)) ||
          Number(updates.salary) < 0
        )
      ) {
        showToast('Enter a valid monthly salary', 'error');
        return false;
      }

      if (
        updates.status !== undefined &&
        !['Active', 'Inactive', 'On Leave'].includes(updates.status)
      ) {
        showToast('Invalid employee status', 'error');
        return false;
      }

      const dbUpdates = {};

      if (
        updates.name !==
        undefined
      )
        dbUpdates.name =
          updates.name;

      if (
        updates.phone !==
        undefined
      )
        dbUpdates.phone =
          updates.phone;

      if (
        updates.email !==
        undefined
      )
        dbUpdates.email =
          updates.email;

      if (
        updates.role !==
        undefined
      )
        dbUpdates.role =
          updates.role;

      if (
        updates.category !==
        undefined
      )
        dbUpdates.category =
          updates.category;

      if (
        updates.address !==
        undefined
      )
        dbUpdates.address =
          updates.address;

      if (
        updates.joiningDate !==
        undefined
      )
        dbUpdates.joining_date =
          updates.joiningDate;

      if (
        updates.salary !==
        undefined
      )
        dbUpdates.salary =
          Number(
            updates.salary
          );

      if (
        updates.status !==
        undefined
      )
        dbUpdates.status =
          updates.status;

      const {
        data,
        error
      } =
        await supabase
          .from('employees')
          .update(
            dbUpdates
          )
          .eq(
            'id',
            empId
          )
          .select('id');

      if (error) {
        console.error(
          'Employee update failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return false;
      }

      if (!data || data.length !== 1 || data[0].id !== empId) {
        showToast('Employee update could not be verified', 'error');
        return false;
      }

      await fetchEmployees();

      return true;
    };

  const deleteEmployee =
    async empId => {
      if (
        typeof empId !== 'string' ||
        !empId.trim()
      ) {
        showToast('Invalid employee ID', 'error');
        return false;
      }

      const { count, error: assignmentError } = await supabase
        .from('deliveries')
        .select('id', { count: 'exact', head: true })
        .eq('assigned_employee_id', empId);

      if (assignmentError || count === null || count === undefined) {
        console.error(
          'Employee delivery assignment check failed:',
          assignmentError
        );
        showToast(
          'Unable to verify employee delivery assignments',
          'error'
        );
        return false;
      }

      if (count > 0) {
        showToast(
          `Cannot delete employee: ${count} assigned delivery record(s). Reassign them first.`,
          'error'
        );
        return false;
      }

      const { data, error } = await supabase
        .from('employees')
        .delete()
        .eq('id', empId)
        .select('id');

      if (error) {
        console.error(
          'Employee delete failed:',
          error
        );

        showToast(
          error.message,
          'error'
        );

        return false;
      }

      if (!data || data.length !== 1 || data[0].id !== empId) {
        showToast(
          'Employee deletion could not be verified',
          'error'
        );
        return false;
      }

      await fetchEmployees();

      return true;
    };

  /*
   * ------------------------------------------------------------
   * DATABASE BACKUP
   * ------------------------------------------------------------
   */

  const exportDatabaseBackup =
    () => {
      const backup = {
        version: '4.0',
        timestamp:
          new Date().toISOString(),
        users: dbUsers,
        products,
        deliveries:
          distributionList,
        subscriptions,
        orders,
        logs: dbLogs
      };

      const blob =
        new Blob(
          [
            JSON.stringify(
              backup,
              null,
              2
            )
          ],
          {
            type:
              'application/json'
          }
        );

      const url =
        URL.createObjectURL(
          blob
        );

      const link =
        document.createElement(
          'a'
        );

      link.href = url;

      link.download =
        `srivari_database_backup_${istDate()}.json`;

      link.click();

      URL.revokeObjectURL(
        url
      );

      showToast(
        'Database backup exported successfully!'
      );
    };

  const importDatabaseBackup = async jsonString => {
    try {
      const data = JSON.parse(jsonString);

      if (!isSupabaseConfigured()) {
        throw new Error('Supabase is not configured.');
      }

      if (!Array.isArray(data.products)) {
        throw new Error('Backup does not contain a valid products list.');
      }

      const backupIds = data.products.map(product => product.id);

      if (
        backupIds.some(id => typeof id !== 'string' || !id.trim()) ||
        new Set(backupIds).size !== backupIds.length
      ) {
        throw new Error('Backup contains invalid or duplicate product IDs.');
      }

      const { data: existingProducts, error: lookupError } =
        await supabase
          .from('products')
          .select('id');

      if (lookupError) throw lookupError;

      const existingIds = new Set(
        (existingProducts || []).map(product => product.id)
      );

      const missingIds = backupIds.filter(id => !existingIds.has(id));

      if (missingIds.length > 0) {
        throw new Error(
          'Backup contains products not in the current catalog: ' +
          missingIds.join(', ') +
          '. Create these products through Add Product first.'
        );
      }

      for (const product of data.products) {
        const { data: updated, error } = await supabase
          .from('products')
          .update({
            name: product.name,
            category: product.category,
            price: Number(product.price ?? 0),
            unit: product.unit || '',
            image: product.image || '',
            description: product.description || '',
            subscription_available:
              product.subscriptionAvailable ?? false,
            nutritional_info: product.nutritionalInfo || {}
          })
          .eq('id', product.id)
          .select('id');

        if (error) throw error;

        if (!updated || updated.length !== 1) {
          throw new Error(
            'Product could not be updated: ' + product.id
          );
        }
      }

      await fetchProducts();

      showToast(
        'Product details restored. Physical inventory was preserved.'
      );

      return true;
    } catch (error) {
      console.error('Backup restore failed:', error);

      showToast(
        error?.message || 'Invalid backup file.',
        'error'
      );

      return false;
    }
  };

  const resetDatabaseToDefaults =
    async () => {
      showToast(
        'Factory reset is disabled for the live Supabase database.',
        'info'
      );
    };

  /*
   * ------------------------------------------------------------
   * CONTEXT
   * ------------------------------------------------------------
   */

  return (
    <AppContext.Provider
      value={{
        /*
         * Auth
         */
        user,
        setUser,
        login,
        logout,
        signUpCustomer,
        authLoading,
        authReady,

        /*
         * Supabase
         */
        supabaseActive,

        /*
         * Products
         */
        products,
        setProducts,
        updateProductStockOrPrice,
        adjustProductInventory,
        addProduct,
        deleteProduct,

        /*
         * Users
         */
        dbUsers,
        addDbUser,
        updateDbUser,
        deleteDbUser,

        /*
         * Subscriptions
         */
        subscriptions,
        fiveAmRoster,
        createSubscription,
        toggleSubscriptionPause,
        cancelSubscription,
        deleteSubscription,
        updateSubscriptionQty,
        fetchSubscriptions,

        /*
         * Orders
         */
        orders,
        placeOrder,
        placeOneTimeOrder,

        /*
         * Deliveries
         */
        distributionList,
        fetchDeliveries,
        updateDistributionStatus,
        updateDeliveryAgent,

        /*
         * One-time orders
         */
        oneTimeOrders,
        fetchOneTimeOrders,
        updateOneTimeOrderStatus,
        updateOneTimePaymentStatus,

        /*
         * Employees
         */
        employees,
        addEmployee,
        updateEmployee,
        deleteEmployee,

        /*
         * Contact queries
         */
        contactQueries,
        submitContactQuery,
        updateContactQueryStatus,
        deleteContactQuery,

        /*
         * Audit
         */
        dbLogs,
        logAction,

        /*
         * Cart
         */
        cart,
        cartOpen,
        setCartOpen,
        checkoutOpen,
        setCheckoutOpen,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        clearCart,
        cartTotal,
        cartItemCount,

        /*
         * Lab
         */
        selectedLabProduct,
        setSelectedLabProduct,

        /*
         * UI
         */
        toast,
        showToast,

        /*
         * Backup
         */
        exportDatabaseBackup,
        importDatabaseBackup,
        resetDatabaseToDefaults
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () =>
  useContext(AppContext);